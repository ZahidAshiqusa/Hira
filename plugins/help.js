'use strict';

// HIRA ULFAT STUDIO — Selector-Only Services Menu (.menu / .help)
// All legacy downloaders, games, utilities, and stickers are intentionally removed from visible menus.
// Hidden direct commands (e.g. .play <query>) continue to execute silently when typed directly.

const { bot } = require('../lib/pluginLoader');
const { SERVICES_CATALOG, STUDIO_BRAND } = require('../shared/catalog.cjs');
const { sendServicesSelectorMenu } = require('../lib/hiraOrderFlow');

async function helpCommand(sock, chatId, message) {
  await sendServicesSelectorMenu(sock, chatId, message);
}

bot(
  {
    command: ['help', 'menu', 'bot', 'list', 'allmenu', 'services', 'order', 'start'],
    menuCommands: ['menu'],
    description: 'Open HIRA ULFAT STUDIO service selector menu',
    category: 'services',
  },
  async (sock, chatId, message) => {
    await helpCommand(sock, chatId, message);
  }
);

module.exports = {
  helpCommand,
  STUDIO_BRAND,
  SERVICES_CATALOG,
};
