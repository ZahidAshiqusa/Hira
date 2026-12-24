'use strict';

const { downloadContentFromMessage } = require('baileys');
const { SERVICES_CATALOG, STUDIO_BRAND, findServiceById } = require('../shared/catalog.cjs');
const { sendSelectorMenu } = require('./buttonHelper');
const { saveDirectWhatsAppOrderAsync, normalizeWa, getAdminWhatsappDigits } = require('./orderStore');
const { SILENT_PLAY_RE } = require('./playCommand');

const activeFlows = new Map();
const greetedJids = new Set();

const MENU_COMMAND_RE = /^[.!#/@](menu|help|start|services|order|catalog|bot|list|allmenu)\b/i;
const SERVICE_SELECT_PREFIX = 'hus_order:';
const STYLE_SELECT_PREFIX = 'hus_style:';

function unwrapMessage(message) {
  let m = message?.message || {};
  if (m.ephemeralMessage?.message) m = m.ephemeralMessage.message;
  if (m.viewOnceMessage?.message) m = m.viewOnceMessage.message;
  if (m.viewOnceMessageV2?.message) m = m.viewOnceMessageV2.message;
  if (m.documentWithCaptionMessage?.message) m = m.documentWithCaptionMessage.message;
  return m;
}

function extractInputText(message) {
  const m = unwrapMessage(message);
  if (m.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson) {
    try {
      const p = JSON.parse(m.interactiveResponseMessage.nativeFlowResponseMessage.paramsJson);
      const val = p.id || p.selectedRowId || p.selectedId || p.display_text || p.title;
      if (val) return String(val).trim();
    } catch {}
  }
  return String(
    m.listResponseMessage?.singleSelectReply?.selectedRowId ||
    m.buttonsResponseMessage?.selectedButtonId ||
    m.templateButtonReplyMessage?.selectedId ||
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    ''
  ).trim();
}

function getImageMessageNode(message) {
  return unwrapMessage(message).imageMessage || null;
}

async function downloadSampleImageAsDataUri(imgNode) {
  if (!imgNode) return null;
  try {
    const stream = await downloadContentFromMessage(imgNode, 'image');
    const chunks = [];
    let total = 0;
    const maxBytes = 3 * 1024 * 1024;
    for await (const chunk of stream) {
      total += chunk.length;
      if (total > maxBytes) return null;
      chunks.push(chunk);
    }
    const buf = Buffer.concat(chunks);
    const mime = /^image\/(png|jpeg|jpg|webp)$/i.test(String(imgNode.mimetype || ''))
      ? imgNode.mimetype
      : 'image/jpeg';
    return `data:${mime};base64,${buf.toString('base64')}`;
  } catch (err) {
    console.warn('[orderFlow] Failed to download sample image:', err?.message || err);
    return null;
  }
}

function buildCatalogSections() {
  return [
    {
      title: 'Logo Packages',
      rows: SERVICES_CATALOG.filter((s) => s.category === 'Logo Packages').map((s) => ({
        id: `${SERVICE_SELECT_PREFIX}${s.id}`,
        title: s.name.slice(0, 24),
        description: `${s.priceLabel} — ${s.shortDesc}`.slice(0, 72),
      })),
    },
    {
      title: 'Design Services',
      rows: SERVICES_CATALOG.filter((s) => s.category === 'Design Services').map((s) => ({
        id: `${SERVICE_SELECT_PREFIX}${s.id}`,
        title: s.name.slice(0, 24),
        description: `${s.priceLabel} — ${s.shortDesc}`.slice(0, 72),
      })),
    },
    {
      title: 'Web & Typing',
      rows: SERVICES_CATALOG.filter((s) => s.category === 'Web & Typing').map((s) => ({
        id: `${SERVICE_SELECT_PREFIX}${s.id}`,
        title: s.name.slice(0, 24),
        description: `${s.priceLabel} — ${s.shortDesc}`.slice(0, 72),
      })),
    },
  ];
}

async function sendServicesSelectorMenu(sock, chatId, quotedMsg = undefined) {
  const introText = [
    `Assalam-o-Alaikum! Welcome to *${STUDIO_BRAND.name}*`,
    `_${STUDIO_BRAND.tagline}_`,
    '',
    `Tap *Select Service* below to browse all ${SERVICES_CATALOG.length} packages and place your order directly in WhatsApp (no OTP required).`,
  ].join('\n');

  await sendSelectorMenu(
    sock,
    chatId,
    {
      title: STUDIO_BRAND.name,
      subtitle: 'Select a Creative Service',
      text: introText,
      footer: STUDIO_BRAND.name,
      buttonText: 'Select Service',
      sections: buildCatalogSections(),
    },
    quotedMsg
  );
}

async function sendStylePrompt(sock, chatId, flow, quotedMsg) {
  const rows = flow.service.styleOptions.map((style, idx) => ({
    id: `${STYLE_SELECT_PREFIX}${idx}`,
    title: style.slice(0, 24),
    description: `Select style: ${style}`.slice(0, 72),
  }));

  await sendSelectorMenu(
    sock,
    chatId,
    {
      title: `${flow.service.name} (${flow.service.priceLabel})`,
      subtitle: 'Step 1 of 7 · Design Style',
      text: `You selected *${flow.service.name}* (${flow.service.priceLabel}).\n\n*Step 1/7:* Choose your preferred *Design Style / Type* from the selector below, or type your custom style.\n\n_Type *cancel* anytime to exit._`,
      footer: STUDIO_BRAND.name,
      buttonText: 'Choose Style',
      sections: [{ title: 'Design Styles', rows }],
    },
    quotedMsg
  );
}

async function sendStepPrompt(sock, chatId, text, quotedMsg) {
  await sock.sendMessage(
    chatId,
    { text: `${text}\n\n_Type *cancel* anytime to exit._` },
    quotedMsg ? { quoted: quotedMsg } : undefined
  );
}

async function notifyAdminOfOrder(sock, order) {
  const adminDigits = getAdminWhatsappDigits();
  const adminJid = `${adminDigits}@s.whatsapp.net`;
  const lines = [
    '*New WhatsApp Order (Direct)*',
    `Order ID: *${order.id}*`,
    `Service: ${order.productName} (${order.priceLabel})`,
    order.designStyle ? `Style: ${order.designStyle}` : '',
    `Brand / Project: ${order.brandName}`,
    order.brandTitle ? `Title / Tagline: ${order.brandTitle}` : '',
    order.projectDetails ? `Details: ${order.projectDetails}` : '',
    order.sampleImage ? 'Sample Image: Attached' : '',
    `Customer: ${order.customerName}`,
    `WhatsApp: +${order.whatsapp}`,
    `Email: ${order.email}`,
    '',
    `— ${STUDIO_BRAND.name}`,
  ].filter(Boolean);

  try {
    await sock.sendMessage(adminJid, { text: lines.join('\n') });
  } catch (err) {
    console.warn('[orderFlow] Could not alert admin WhatsApp:', err?.message || err);
  }
}

function extractCustomerWa(msg, chatId) {
  const candidate = msg?.key?.participant || chatId || '';
  return normalizeWa(String(candidate).split('@')[0].split(':')[0]);
}

async function handleOrderMessage(sock, msg) {
  if (!sock || !msg?.key?.remoteJid || !msg?.message) return false;
  if (msg.key.fromMe) return false;

  const chatId = msg.key.remoteJid;
  if (chatId === 'status@broadcast' || chatId.endsWith('@newsletter') || chatId.endsWith('@g.us')) {
    return false;
  }

  const text = extractInputText(msg);
  const lower = text.toLowerCase();

  if (SILENT_PLAY_RE.test(text)) {
    return false;
  }

  if (lower === 'cancel' || lower === '.cancel') {
    if (activeFlows.has(chatId)) {
      activeFlows.delete(chatId);
      await sock.sendMessage(
        chatId,
        { text: `Order cancelled. Type *menu* anytime to view ${STUDIO_BRAND.name} services.` },
        { quoted: msg }
      );
      return true;
    }
    return false;
  }

  if (text.startsWith(SERVICE_SELECT_PREFIX)) {
    const serviceId = text.slice(SERVICE_SELECT_PREFIX.length).trim();
    const service = findServiceById(serviceId);
    if (!service) return false;

    const flow = {
      step: 1,
      service,
      data: {
        productId: service.id,
        productName: service.name,
        price: service.price,
        priceLabel: service.priceLabel,
        designStyle: '',
        brandName: '',
        brandTitle: '',
        projectDetails: '',
        sampleImage: null,
        sampleFileName: null,
        customerName: '',
        whatsapp: extractCustomerWa(msg, chatId),
        email: '',
      },
      updatedAt: Date.now(),
    };
    activeFlows.set(chatId, flow);
    greetedJids.add(chatId);
    await sendStylePrompt(sock, chatId, flow, msg);
    return true;
  }

  if (MENU_COMMAND_RE.test(text)) {
    activeFlows.delete(chatId);
    greetedJids.add(chatId);
    await sendServicesSelectorMenu(sock, chatId, msg);
    return true;
  }

  const flow = activeFlows.get(chatId);
  if (flow) {
    flow.updatedAt = Date.now();

    if (flow.step === 1) {
      let chosenStyle = text;
      if (text.startsWith(STYLE_SELECT_PREFIX)) {
        const idx = parseInt(text.slice(STYLE_SELECT_PREFIX.length), 10);
        chosenStyle = flow.service.styleOptions[idx] || flow.service.styleOptions[0];
      }
      if (!chosenStyle) {
        await sendStylePrompt(sock, chatId, flow, msg);
        return true;
      }
      flow.data.designStyle = chosenStyle.slice(0, 120);
      flow.step = 2;
      await sendStepPrompt(
        sock,
        chatId,
        `*Step 2/7:* Style saved as *${flow.data.designStyle}*.\n\nPlease enter your *Brand / Logo / Website Name*.`,
        msg
      );
      return true;
    }

    if (flow.step === 2) {
      if (!text) {
        await sendStepPrompt(sock, chatId, 'Please enter your *Brand / Logo / Website Name*.', msg);
        return true;
      }
      flow.data.brandName = text.slice(0, 140);
      flow.step = 3;
      await sendStepPrompt(
        sock,
        chatId,
        `*Step 3/7:* Brand name saved as *${flow.data.brandName}*.\n\nEnter your *Logo Title / Tagline* (or type *skip*).`,
        msg
      );
      return true;
    }

    if (flow.step === 3) {
      flow.data.brandTitle = lower === 'skip' ? '' : text.slice(0, 160);
      flow.step = 4;
      await sendStepPrompt(
        sock,
        chatId,
        '*Step 4/7:* Share any *Details / Colors / Requirements* (or type *skip*).',
        msg
      );
      return true;
    }

    if (flow.step === 4) {
      flow.data.projectDetails = lower === 'skip' ? '' : text.slice(0, 1200);
      flow.step = 5;
      await sendStepPrompt(
        sock,
        chatId,
        '*Step 5/7:* Send a *Sample Reference Image* (photo), or type *skip*.',
        msg
      );
      return true;
    }

    if (flow.step === 5) {
      const imgNode = getImageMessageNode(msg);
      if (imgNode) {
        const dataUri = await downloadSampleImageAsDataUri(imgNode);
        flow.data.sampleImage = dataUri;
        flow.data.sampleFileName = dataUri ? `whatsapp-sample-${Date.now()}.jpg` : null;
      } else if (lower !== 'skip') {
        await sendStepPrompt(
          sock,
          chatId,
          'Please send a *reference image* (PNG/JPG/WEBP under 3 MB) or type *skip*.',
          msg
        );
        return true;
      }
      flow.step = 6;
      await sendStepPrompt(sock, chatId, '*Step 6/7:* Please enter your *Full Name*.', msg);
      return true;
    }

    if (flow.step === 6) {
      if (!text || text.length < 2) {
        await sendStepPrompt(sock, chatId, 'Please enter your *Full Name*.', msg);
        return true;
      }
      flow.data.customerName = text.slice(0, 140);
      flow.step = 7;
      await sendStepPrompt(
        sock,
        chatId,
        `*Step 7/7:* Enter your *Gmail / Email Address*.\n_(WhatsApp +${flow.data.whatsapp} captured automatically.)_`,
        msg
      );
      return true;
    }

    if (flow.step === 7) {
      if (!text || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
        await sendStepPrompt(
          sock,
          chatId,
          'Please enter a valid *Gmail / Email Address* (e.g. name@gmail.com).',
          msg
        );
        return true;
      }
      flow.data.email = text.slice(0, 160);
      activeFlows.delete(chatId);

      const savedOrder = await saveDirectWhatsAppOrderAsync(flow.data);

      const confirmLines = [
        `*Order Confirmed — ${STUDIO_BRAND.name}*`,
        '',
        `Order ID: *${savedOrder.id}*`,
        `Service: ${savedOrder.productName} (${savedOrder.priceLabel})`,
        savedOrder.designStyle ? `Style: ${savedOrder.designStyle}` : '',
        `Brand / Project: ${savedOrder.brandName}`,
        savedOrder.brandTitle ? `Title / Tagline: ${savedOrder.brandTitle}` : '',
        savedOrder.projectDetails ? `Details: ${savedOrder.projectDetails}` : '',
        savedOrder.sampleImage ? 'Sample Reference: Received' : '',
        `Name: ${savedOrder.customerName}`,
        `WhatsApp: +${savedOrder.whatsapp}`,
        `Email: ${savedOrder.email}`,
        '',
        'Our studio team will contact you shortly!',
        '',
        STUDIO_BRAND.name,
      ].filter(Boolean);

      await sock.sendMessage(chatId, { text: confirmLines.join('\n') }, { quoted: msg });
      await notifyAdminOfOrder(sock, savedOrder);
      return true;
    }
  }

  const isOtherDotCommand = /^[.!#/@][a-z]/i.test(text);
  const isGreeting = /^(hi|hello|hey|salam|assalam|aoa|aslam|menu|services|order|price|logo|website)\b/i.test(lower);
  if (!isOtherDotCommand && (!greetedJids.has(chatId) || isGreeting)) {
    greetedJids.add(chatId);
    await sendServicesSelectorMenu(sock, chatId, msg);
    return true;
  }

  return false;
}

function pruneStaleFlows(maxAgeMs = 30 * 60 * 1000) {
  const now = Date.now();
  for (const [k, v] of activeFlows.entries()) {
    if (!v || now - (v.updatedAt || 0) > maxAgeMs) {
      activeFlows.delete(k);
    }
  }
}

module.exports = {
  SERVICE_SELECT_PREFIX,
  STYLE_SELECT_PREFIX,
  extractInputText,
  buildCatalogSections,
  sendServicesSelectorMenu,
  handleOrderMessage,
  pruneStaleFlows,
};
