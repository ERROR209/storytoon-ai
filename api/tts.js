const crypto = require('crypto');

const TRUSTED_CLIENT_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const WIN_EPOCH = 11644473600n;
const S_TO_NS = 10000000n;

function generateSecMsGec() {
  const nowSec = BigInt(Math.floor(Date.now() / 1000));
  let ticks = (nowSec + WIN_EPOCH) * S_TO_NS;
  ticks -= ticks % 3000000000n;
  const str = `${ticks}${TRUSTED_CLIENT_TOKEN}`;
  return crypto.createHash('sha256').update(str, 'ascii').digest('hex').toUpperCase();
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Fix common Hinglish words that English-Indian TTS mispronounces
function cleanHinglishPronunciation(text) {
  return String(text || '')
    .replace(/\btharki\b/gi, 'tharrki')
    .replace(/\btune\b/gi, 'toone')
    .replace(/\bband baja/gi, 'baand baja')
    .replace(/\bsaale\b/gi, 'saaley')
    .replace(/\bkamine\b/gi, 'kameeney')
    .replace(/\bchomu\b/gi, 'chomoo')
    .replace(/\bpagli\b/gi, 'paglee')
    .replace(/\bdidi\b/gi, 'deedee')
    .replace(/\bbehen\b/gi, 'behan')
    .replace(/\bbhabhi\b/gi, 'bhaabhi');
}

// 1. Free OpenAI.fm (gpt-4o-mini-tts) with real emotional acting instructions
async function synthesizeOpenAIFM(text, char = 'hero', emotion = 'normal') {
  const voiceMap = {
    hero: 'ash',
    bro: 'verse',
    villain: 'onyx',
    npc: 'ballad',
    gf: 'coral',
    sister: 'nova',
    mom: 'shimmer',
    bhabhi: 'sage'
  };
  const voice = voiceMap[char] || 'ash';

  const roleDesc = {
    hero: 'young Indian guy speaking natural casual Hinglish',
    bro: 'energetic funny Indian best friend speaking fast Hinglish',
    villain: 'strict heavy-voiced Indian boss or uncle',
    gf: 'expressive young Indian girlfriend speaking Hinglish',
    sister: 'sharp, witty younger Indian sister speaking Hinglish',
    mom: 'dramatic Indian mother speaking Hindi-English',
    bhabhi: 'playful Indian woman speaking Hinglish'
  }[char] || 'natural Indian speaker';

  const emotionDesc = {
    angry: 'Sound genuinely angry, loud, and dramatic like a Bollywood comedy argument.',
    shocked: 'Sound shocked, panicked, and breathless with high energy.',
    sweat: 'Sound nervous, stammering slightly, trying to make excuses.',
    crying: 'Sound heartbroken and overly dramatic like crying in a soap opera.',
    smug: 'Sound sarcastic, confident, and teasing.',
    normal: 'Speak naturally with lively human pauses, warmth, and Indian Hinglish accent.'
  }[emotion] || 'Speak naturally with lively Indian Hinglish accent.';

  const prompt = `Act as a ${roleDesc}. ${emotionDesc} Pronounce Hindi words accurately with natural Indian intonation.`;

  const form = new URLSearchParams();
  form.append('input', cleanHinglishPronunciation(text));
  form.append('prompt', prompt);
  form.append('voice', voice);
  form.append('vibe', 'dramatic');

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 11000);
  try {
    const res = await fetch('https://www.openai.fm/api/generate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Origin': 'https://www.openai.fm',
        'Referer': 'https://www.openai.fm/',
        'User-Agent': 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36'
      },
      signal: ctrl.signal,
      body: form.toString()
    });
    if (!res.ok) throw new Error(`OpenAI.fm HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf || buf.length < 400) throw new Error('OpenAI.fm returned empty audio');
    return { buffer: buf, mime: res.headers.get('content-type') || 'audio/mpeg' };
  } finally {
    clearTimeout(timer);
  }
}

// 2. Improved Neural Fallback (uses Hindi-native Madhur/Swara for Hinglish so words aren't butchered)
function getNaturalVoiceConfig(char = 'hero', emotion = 'normal') {
  let voice = 'hi-IN-MadhurNeural';
  let lang = 'hi-IN';
  let pitch = '+0Hz';
  let rate = '+3%';

  if (char === 'bro') {
    voice = 'hi-IN-MadhurNeural';
    pitch = '+10Hz';
    rate = '+8%';
  } else if (char === 'gf') {
    voice = 'hi-IN-SwaraNeural';
    pitch = '+4Hz';
    rate = '+4%';
  } else if (char === 'sister') {
    voice = 'en-IN-NeerjaNeural';
    lang = 'en-IN';
    pitch = '+6Hz';
    rate = '+6%';
  } else if (char === 'mom' || char === 'bhabhi') {
    voice = 'hi-IN-SwaraNeural';
    pitch = '-4Hz';
    rate = '+0%';
  } else if (char === 'villain') {
    voice = 'hi-IN-MadhurNeural';
    pitch = '-11Hz';
    rate = '-3%';
  }

  if (emotion === 'angry') {
    rate = '+8%';
    pitch = char === 'villain' ? '-7Hz' : '+6Hz';
  } else if (emotion === 'shocked' || emotion === 'sweat') {
    rate = '+7%';
    pitch = '+7Hz';
  } else if (emotion === 'crying') {
    rate = '-6%';
    pitch = '-5Hz';
  }

  return { voice, lang, pitch, rate };
}

function synthesizeEdgeNeural(text, char = 'hero', emotion = 'normal') {
  return new Promise((resolve, reject) => {
    const cleaned = cleanHinglishPronunciation(text);
    const { voice, lang, pitch, rate } = getNaturalVoiceConfig(char, emotion);
    const reqId = crypto.randomBytes(16).toString('hex');
    const secMsGec = generateSecMsGec();
    const wsUrl = `wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}&Sec-MS-GEC=${secMsGec}&Sec-MS-GEC-Version=1-130.0.2849.68&ConnectionId=${reqId}`;

    const WebSocketImpl = global.WebSocket || require('ws');
    const ws = new WebSocketImpl(wsUrl, {
      headers: {
        'Pragma': 'no-cache',
        'Cache-Control': 'no-cache',
        'Origin': 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0'
      }
    });

    const audioChunks = [];
    const timer = setTimeout(() => {
      try { ws.close(); } catch {}
      reject(new Error('Edge Neural timeout'));
    }, 9000);

    ws.onopen = () => {
      const cfg = `X-Timestamp:${new Date().toISOString()}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":false,"wordBoundaryEnabled":false},"outputFormat":"audio-24khz-96kbitrate-mono-mp3"}}}}`;
      ws.send(cfg);

      const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='${lang}'><voice name='${voice}'><prosody pitch='${pitch}' rate='${rate}'>${escapeXml(cleaned)}</prosody></voice></speak>`;
      const msg = `X-RequestId:${reqId}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${new Date().toISOString()}\r\nPath:ssml\r\n\r\n${ssml}`;
      ws.send(msg);
    };

    ws.onmessage = async (event) => {
      const data = event.data;
      if (typeof data === 'string') {
        if (data.includes('Path:turn.end')) {
          clearTimeout(timer);
          try { ws.close(); } catch {}
          if (audioChunks.length === 0) return reject(new Error('Empty audio stream'));
          resolve(Buffer.concat(audioChunks));
        }
      } else {
        const buf = Buffer.isBuffer(data)
          ? data
          : Buffer.from(data instanceof ArrayBuffer ? data : await data.arrayBuffer());
        if (buf.length > 2) {
          const headerLen = buf.readUInt16BE(0);
          const headerStr = buf.subarray(2, 2 + headerLen).toString('utf8');
          if (headerStr.includes('Path:audio')) {
            audioChunks.push(buf.subarray(2 + headerLen));
          }
        }
      }
    };

    ws.onerror = (err) => {
      clearTimeout(timer);
      reject(new Error(err?.message || 'Edge WebSocket error'));
    };
  });
}

async function synthesizeSarvamTTS(text, char = 'hero', emotion = 'normal', sarvamKey = '') {
  if (!sarvamKey) throw new Error('Missing Sarvam API key');
  const v3Speakers = {
    hero: 'shubh',
    bro: 'aditya',
    villain: 'rahul',
    npc: 'amit',
    gf: 'priya',
    sister: 'neha',
    mom: 'pooja',
    bhabhi: 'kavya'
  };
  const v2Speakers = {
    hero: 'abhilash',
    bro: 'karun',
    villain: 'hitesh',
    npc: 'abhilash',
    gf: 'anushka',
    sister: 'vidya',
    mom: 'manisha',
    bhabhi: 'manisha'
  };
  const pace = emotion === 'angry' ? 1.08 : (emotion === 'crying' ? 0.94 : 1.02);

  for (const model of ['bulbul:v3', 'bulbul:v2']) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    try {
      const body = model === 'bulbul:v3'
        ? {
            text,
            target_language_code: 'hi-IN',
            speaker: v3Speakers[char] || 'shubh',
            pace,
            speech_sample_rate: 24000,
            model: 'bulbul:v3'
          }
        : {
            inputs: [text],
            target_language_code: 'hi-IN',
            speaker: v2Speakers[char] || 'abhilash',
            pace,
            loudness: 1.2,
            speech_sample_rate: 24000,
            enable_preprocessing: true,
            model: 'bulbul:v2'
          };

      const res = await fetch('https://api.sarvam.ai/text-to-speech', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-subscription-key': sarvamKey
        },
        signal: ctrl.signal,
        body: JSON.stringify(body)
      });
      if (!res.ok) continue;
      const data = await res.json();
      const b64 = data.audios && data.audios[0];
      if (b64) return { buffer: Buffer.from(b64, 'base64'), mime: 'audio/wav' };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error('Sarvam API key invalid or quota exhausted');
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const { text, char = 'hero', emotion = 'normal', provider = 'openaifm', sarvamKey = '' } = req.body || {};
    if (!text || !text.trim()) return res.status(400).json({ error: 'Missing text' });

    if (provider === 'sarvam') {
      const out = await synthesizeSarvamTTS(text.trim(), char, emotion, sarvamKey);
      res.setHeader('Content-Type', out.mime);
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).send(out.buffer);
    }

    if (provider === 'openaifm') {
      try {
        const out = await synthesizeOpenAIFM(text.trim(), char, emotion);
        res.setHeader('Content-Type', out.mime);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).send(out.buffer);
      } catch {
        const fallbackBuf = await synthesizeEdgeNeural(text.trim(), char, emotion);
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).send(fallbackBuf);
      }
    }

    const audioBuf = await synthesizeEdgeNeural(text.trim(), char, emotion);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(audioBuf);
  } catch (err) {
    return res.status(502).json({ error: err.message });
  }
};
