'use strict';

const { sendButtons } = require('kango-wa');
const { getContentType, normalizeMessageContent } = require('baileys');
const { getBotBrand } = require('./config');

const MAX_ROWS_PER_SECTION = 10;

function sanitizeRow(row, idx) {
  const id = String(row?.id || row?.rowId || `opt_${idx + 1}`).trim();
  const title = String(row?.title || id || `Option ${idx + 1}`)
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, 24);
  const desc = row?.description
    ? String(row.description).replace(/[\r\n]+/g, ' ').trim().slice(0, 72)
    : '';
  return {
    id,
    title,
    ...(desc ? { description: desc } : {}),
  };
}

function chunkSections(sections = []) {
  const result = [];
  let idx = 0;
  for (const sec of sections) {
    if (!sec || !Array.isArray(sec.rows) || sec.rows.length === 0) continue;
    const title = String(sec.title || 'Options').slice(0, 24);
    const cleaned = sec.rows.map((r) => sanitizeRow(r, idx++));
    for (let i = 0; i < cleaned.length; i += MAX_ROWS_PER_SECTION) {
      const part = i === 0 ? '' : ` (${Math.floor(i / MAX_ROWS_PER_SECTION) + 1})`;
      result.push({
        title: `${title.slice(0, 20)}${part}`.slice(0, 24),
        rows: cleaned.slice(i, i + MAX_ROWS_PER_SECTION),
      });
    }
  }
  return result;
}

function buildFallbackText(bodyText, sections = []) {
  const lines = [String(bodyText || '').trim()];
  for (const sec of sections) {
    lines.push('');
    lines.push(`*${sec.title}*`);
    for (const r of sec.rows || []) {
      lines.push(`• *${r.title}*${r.description ? ` — ${r.description}` : ''} (\`${r.id}\`)`);
    }
  }
  return lines.join('\n').trim();
}

function getSafeQuoted(quotedMsg) {
  if (!quotedMsg || !quotedMsg.key?.id || !quotedMsg.message) return undefined;
  try {
    return getContentType(normalizeMessageContent(quotedMsg.message)) ? quotedMsg : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Send a clean native WhatsApp interactive selector menu (`single_select`),
 * falling back cleanly to legacy listMessage, kango-wa buttons, or text.
 */
async function sendSelectorMenu(sock, jid, opts = {}, quotedMsg = undefined) {
  if (!sock || typeof sock.sendMessage !== 'function') {
    throw new Error('WhatsApp socket is not connected.');
  }

  const brand = getBotBrand();
  const title = String(opts.title || brand.name).slice(0, 60);
  const subtitle = String(opts.subtitle || '').slice(0, 60);
  const body = String(opts.text || 'Please select an option below:').slice(0, 1800);
  const footer = String(opts.footer || brand.caption).slice(0, 60);
  const buttonText = String(opts.buttonText || opts.menuTitle || 'Select Service').slice(0, 20);
  const sections = chunkSections(opts.sections || []);
  const safeQuoted = getSafeQuoted(quotedMsg);
  const sendOpts = safeQuoted ? { quoted: safeQuoted } : undefined;

  // Primary: Native single_select interactive drawer
  try {
    return await sock.sendMessage(
      jid,
      {
        interactive: {
          header: {
            title,
            ...(subtitle ? { subtitle } : {}),
          },
          body,
          footer,
          nativeFlow: {
            buttons: [
              {
                type: 'single_select',
                title: buttonText,
                sections: sections.map((sec) => ({
                  title: sec.title,
                  rows: sec.rows.map((r) => ({
                    id: r.id,
                    title: r.title,
                    description: r.description || '',
                  })),
                })),
              },
            ],
            messageVersion: 1,
          },
        },
      },
      sendOpts
    );
  } catch (nativeErr) {
    console.warn('[buttonHelper] single_select failed, trying listMessage:', nativeErr?.message || nativeErr);
  }

  // Fallback 1: Legacy listMessage
  try {
    return await sock.sendMessage(
      jid,
      {
        list: {
          title,
          body,
          buttonText,
          footer,
          sections,
        },
      },
      sendOpts
    );
  } catch (listErr) {
    console.warn('[buttonHelper] listMessage failed, trying kango-wa buttons:', listErr?.message || listErr);
  }

  // Fallback 2: kango-wa quick replies
  const flatRows = sections.flatMap((s) => s.rows || []).slice(0, 10);
  try {
    return await sendButtons(sock, jid, {
      text: body,
      footer,
      buttons: flatRows.map((r) => ({ id: r.id, text: r.title })),
      ...(safeQuoted ? { quoted: safeQuoted } : {}),
    });
  } catch (btnErr) {
    console.warn('[buttonHelper] sendButtons failed, sending text fallback:', btnErr?.message || btnErr);
  }

  // Fallback 3: Plain formatted text menu
  return await sock.sendMessage(
    jid,
    { text: buildFallbackText(body, sections) },
    sendOpts
  );
}

module.exports = {
  sendSelectorMenu,
  chunkSections,
  buildFallbackText,
};
