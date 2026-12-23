// HIRA ULFAT STUDIO - Settings
// All values are read strictly from server-side environment variables.

const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.join(__dirname, '.env.zeb') });
dotenv.config({ override: false });

const DEFAULT_ADMIN_WA = '923044541401';

const settings = {
  botName:     process.env.BOT_NAME     || 'HIRA ULFAT STUDIO',
  botOwner:    process.env.BOT_OWNER    || 'HIRA ULFAT STUDIO',
  ownerName:   process.env.BOT_OWNER    || 'HIRA ULFAT STUDIO',
  caption:     process.env.BOT_CAPTION  || 'HIRA ULFAT STUDIO',
  packname:    process.env.PACK_NAME    || 'HIRA ULFAT STUDIO',
  author:      process.env.PACK_AUTHOR  || 'HIRA ULFAT STUDIO',
  description: 'HIRA ULFAT STUDIO — Premium Creative Designs & Digital Services',
  version:     '1.0.0',

  ownerNumber: (process.env.ADMIN_WHATSAPP_NUMBER || process.env.OWNER_NUMBER || DEFAULT_ADMIN_WA).replace(/[^0-9]/g, '') || DEFAULT_ADMIN_WA,

  prefix:      process.env.PREFIX       || '.',
  timezone:    process.env.TIMEZONE     || 'Asia/Karachi',
  commandMode: process.env.COMMAND_MODE || 'public',

  AUTO_STATUS_REACT:  process.env.AUTO_STATUS_REACT  || 'false',
  AUTO_STATUS_REPLY:  process.env.AUTO_STATUS_REPLY  || 'false',
  AUTO_STATUS_MSG:    process.env.AUTO_STATUS_MSG     || 'HIRA ULFAT STUDIO',
  AUTOREAD:           process.env.AUTOREAD            || 'false',
  AUTOTYPE:           process.env.AUTOTYPE            || 'false',
  AUTORECORD:         process.env.AUTORECORD          || 'false',
  AUTORECORDTYPE:     process.env.AUTORECORDTYPE      || 'false',
  ALWAYSONLINE:       process.env.ALWAYSONLINE        || 'false',

  giphyApiKey: process.env.GIPHY_API_KEY || '',
};

module.exports = settings;
