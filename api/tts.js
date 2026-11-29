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

// Safe ASCII-phonetic Hinglish polish (never breaks Edge WebSocket UTF-8 framing, sounds 100% Desi on hi-IN voices)
function polishDesiPhonetics(text) {
  return String(text || '')
    .replace(/[^\x00-\x7F]/g, ' ')
    .replace(/\babey\b/gi, 'abay')
    .replace(/\bsaale\b/gi, 'saaley')
    .replace(/\bsaala\b/gi, 'saalaa')
    .replace(/\bsaali\b/gi, 'saalee')
    .replace(/\bkamine\b/gi, 'kameeney')
    .replace(/\bkamina\b/gi, 'kameenaa')
    .replace(/\bharami\b/gi, 'haraamee')
    .replace(/\bchutiya\b/gi, 'chootiyaa')
    .replace(/\bchutiye\b/gi, 'chootiyey')
    .replace(/\bbhosdike\b/gi, 'bhosdeekey')
    .replace(/\bmadarchod\b/gi, 'maadarchod')
    .replace(/\bbehenchod\b/gi, 'behanchod')
    .replace(/\bgandu\b/gi, 'gaandoo')
    .replace(/\btharki\b/gi, 'tharrkee')
    .replace(/\bchomu\b/gi, 'chomoo')
    .replace(/\bpagli\b/gi, 'paglee')
    .replace(/\bchoti\b/gi, 'chhotee')
    .replace(/\bchhoti\b/gi, 'chhotee')
    .replace(/\bdidi\b/gi, 'deedee')
    .replace(/\bbehen\b/gi, 'behan')
    .replace(/\bbhabhi\b/gi, 'bhaabhee')
    .replace(/\btune\b/gi, 'tooney')
    .replace(/\btujhe\b/gi, 'tujhey')
    .replace(/\bkyun\b/gi, 'kyoon')
    .replace(/\bkyu\b/gi, 'kyoo')
    .replace(/\baukaat\b/gi, 'aukaat')
    .replace(/\baukad\b/gi, 'aukaat')
    .replace(/\s+/g, ' ')
    .trim();
}

function getCharacterVoiceConfig(char = 'hero', emotion = 'normal') {
  let voice = 'hi-IN-MadhurNeural';
  let lang = 'hi-IN';
  let pitch = '+0Hz';
  let rate = '+3%';

  if (char === 'bro') {
    voice = 'hi-IN-MadhurNeural';
    pitch = '+11Hz';
    rate = '+9%';
  } else if (char === 'villain') {
    voice = 'hi-IN-MadhurNeural';
    pitch = '-12Hz';
    rate = '-4%';
  } else if (char === 'gf') {
    voice = 'hi-IN-SwaraNeural';
    pitch = '+3Hz';
    rate = '+4%';
  } else if (char === 'sister') {
    voice = 'hi-IN-SwaraNeural';
    pitch = '+11Hz';
    rate = '+8%';
  } else if (char === 'mom' || char === 'bhabhi') {
    voice = 'hi-IN-SwaraNeural';
    pitch = '-5Hz';
    rate = '+0%';
  }

  if (emotion === 'angry') {
    rate = '+9%';
    pitch = char === 'villain' ? '-8Hz' : '+7Hz';
  } else if (emotion === 'shocked' || emotion === 'sweat') {
    rate = '+8%';
    pitch = '+8Hz';
  } else if (emotion === 'crying') {
    rate = '-6%';
    pitch = '-5Hz';
  }

  return { voice, lang, pitch, rate };
}

function synthesizeEdgeOnce(cleanedText, voice, lang, pitch, rate) {
  return new Promise((resolve, reject) => {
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

      const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='${lang}'><voice name='${voice}'><prosody pitch='${pitch}' rate='${rate}'>${escapeXml(cleanedText)}</prosody></voice></speak>`;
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

async function synthesizeEdgeReliable(text, char = 'hero', emotion = 'normal') {
  const cleaned = polishDesiPhonetics(text) || 'Haan bhai';
  const { voice, lang, pitch, rate } = getCharacterVoiceConfig(char, emotion);
  try {
    return await synthesizeEdgeOnce(cleaned, voice, lang, pitch, rate);
  } catch {
    // Retry once with en-IN Prabhat/Neerja if hi-IN had a transient glitch
    const isFem = ['gf', 'sister', 'mom', 'bhabhi'].includes(char);
    const fbVoice = isFem ? 'en-IN-NeerjaNeural' : 'en-IN-PrabhatNeural';
    return await synthesizeEdgeOnce(cleaned, fbVoice, 'en-IN', pitch, rate);
  }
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
    const { text, char = 'hero', emotion = 'normal', provider = 'neural', sarvamKey = '' } = req.body || {};
    if (!text || !text.trim()) return res.status(400).json({ error: 'Missing text' });

    if (provider === 'sarvam') {
      const out = await synthesizeSarvamTTS(text.trim(), char, emotion, sarvamKey);
      res.setHeader('Content-Type', out.mime);
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).send(out.buffer);
    }

    const audioBuf = await synthesizeEdgeReliable(text.trim(), char, emotion);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(audioBuf);
  } catch (err) {
    return res.status(502).json({ error: err.message });
  }
};
