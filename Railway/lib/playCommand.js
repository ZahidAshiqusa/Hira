'use strict';

const axios = require('axios');
const yts = require('yt-search');

const SILENT_PLAY_RE = /^[.!#/@](play|playaudio|ytplay|song|mp3|music|ytmp3|ytdl)\b/i;

const CNV_KEY_URL = 'https://cnv.cx/v2/sanity/key';
const CNV_CONVERTER_URL = 'https://cnv.cx/v2/converter';
const YT_PARI_API_URL = 'https://yt-down-pari.vercel.app/api/download';

const CNV_HEADERS = {
  origin: 'https://frame.y2meta-uk.com',
  referer: 'https://frame.y2meta-uk.com/',
  'user-agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Mobile Safari/537.36',
  accept: '*/*',
};

function extractYoutubeId(input) {
  const str = String(input || '').trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(str)) return str;
  const match = str.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|v\/))([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
}

async function resolveVideo(queryOrUrl) {
  const trimmed = String(queryOrUrl || '').trim();
  if (!trimmed) return null;

  const directId = extractYoutubeId(trimmed);
  if (directId) {
    try {
      const info = await yts({ videoId: directId });
      if (info?.title) {
        return {
          videoId: directId,
          url: `https://www.youtube.com/watch?v=${directId}`,
          title: info.title,
          timestamp: info.timestamp || 'N/A',
          author: info.author?.name || 'YouTube',
        };
      }
    } catch {}
    return {
      videoId: directId,
      url: `https://www.youtube.com/watch?v=${directId}`,
      title: 'YouTube Audio',
      timestamp: 'N/A',
      author: 'YouTube',
    };
  }

  const res = await yts(trimmed);
  const v = Array.isArray(res?.videos) ? res.videos[0] : null;
  if (!v) return null;
  const vid = extractYoutubeId(v.url) || v.videoId;
  return {
    videoId: vid,
    url: `https://www.youtube.com/watch?v=${vid}`,
    title: v.title || 'YouTube Audio',
    timestamp: v.timestamp || 'N/A',
    author: v.author?.name || 'YouTube',
  };
}

async function fetchAudioUrlViaCnv(youtubeUrl) {
  const keyRes = await axios.get(CNV_KEY_URL, { headers: CNV_HEADERS, timeout: 12_000 });
  const key = keyRes?.data?.key;
  if (!key) throw new Error('Converter key unavailable');
  const form = new URLSearchParams({
    link: youtubeUrl,
    format: 'mp3',
    audioBitrate: '128',
    videoQuality: '720',
    filenameStyle: 'pretty',
    vCodec: 'h264',
  });
  const convRes = await axios.post(CNV_CONVERTER_URL, form.toString(), {
    headers: {
      ...CNV_HEADERS,
      key,
      'content-type': 'application/x-www-form-urlencoded',
    },
    timeout: 30_000,
  });
  const dlUrl = convRes?.data?.url;
  if (!dlUrl) throw new Error('Converter did not return an audio URL');
  return dlUrl;
}

async function fetchAudioUrlViaPari(youtubeUrl) {
  const res = await axios.get(YT_PARI_API_URL, {
    params: { url: youtubeUrl, format: 'mp3' },
    timeout: 25_000,
  });
  const dlUrl = res?.data?.url || res?.data?.downloadUrl || res?.data?.result?.url;
  if (!dlUrl) throw new Error('Fallback audio API returned no link');
  return dlUrl;
}

async function handleHiddenPlayCommand(sock, msg, text) {
  if (!SILENT_PLAY_RE.test(text)) return false;

  const chatId = msg.key.remoteJid;
  const query = text.replace(SILENT_PLAY_RE, '').trim();
  if (!query) {
    await sock.sendMessage(
      chatId,
      { text: 'Usage: `.play <song name or YouTube URL>`' },
      { quoted: msg }
    );
    return true;
  }

  try {
    await sock.sendMessage(chatId, { react: { text: '⏳', key: msg.key } });
  } catch {}

  try {
    const video = await resolveVideo(query);
    if (!video) {
      await sock.sendMessage(chatId, { text: 'No matching audio found for that query.' }, { quoted: msg });
      return true;
    }

    let dlUrl = null;
    try {
      dlUrl = await fetchAudioUrlViaCnv(video.url);
    } catch {
      dlUrl = await fetchAudioUrlViaPari(video.url);
    }

    const audioRes = await axios.get(dlUrl, {
      responseType: 'arraybuffer',
      timeout: 45_000,
      maxContentLength: 25 * 1024 * 1024,
    });
    const audioBuffer = Buffer.from(audioRes.data);
    const safeTitle = String(video.title || 'audio').replace(/[^\w\s-]/g, '').trim().slice(0, 60) || 'audio';

    await sock.sendMessage(
      chatId,
      {
        audio: audioBuffer,
        mimetype: 'audio/mpeg',
        fileName: `${safeTitle}.mp3`,
        ptt: false,
      },
      { quoted: msg }
    );

    try {
      await sock.sendMessage(chatId, { react: { text: '✅', key: msg.key } });
    } catch {}
  } catch (err) {
    console.warn('[playCommand] failed:', err?.message || err);
    try {
      await sock.sendMessage(chatId, { react: { text: '❌', key: msg.key } });
    } catch {}
    await sock.sendMessage(
      chatId,
      { text: 'Could not download audio right now. Please try another song name or link.' },
      { quoted: msg }
    );
  }

  return true;
}

module.exports = {
  SILENT_PLAY_RE,
  handleHiddenPlayCommand,
};
