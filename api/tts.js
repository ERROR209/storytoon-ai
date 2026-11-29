const { Communicate } = require('edge-tts-universal');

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
  let fallbackVoice = 'en-IN-PrabhatNeural';
  let pitch = '+0Hz';
  let rate = '+4%';

  if (char === 'bro') {
    voice = 'hi-IN-MadhurNeural';
    fallbackVoice = 'en-IN-PrabhatNeural';
    pitch = '+12Hz';
    rate = '+10%';
  } else if (char === 'villain') {
    voice = 'hi-IN-MadhurNeural';
    fallbackVoice = 'en-IN-PrabhatNeural';
    pitch = '-12Hz';
    rate = '-4%';
  } else if (char === 'gf') {
    voice = 'hi-IN-SwaraNeural';
    fallbackVoice = 'en-IN-NeerjaNeural';
    pitch = '+3Hz';
    rate = '+5%';
  } else if (char === 'sister') {
    voice = 'hi-IN-SwaraNeural';
    fallbackVoice = 'en-IN-NeerjaNeural';
    pitch = '+12Hz';
    rate = '+9%';
  } else if (char === 'mom' || char === 'bhabhi') {
    voice = 'hi-IN-SwaraNeural';
    fallbackVoice = 'en-IN-NeerjaNeural';
    pitch = '-5Hz';
    rate = '+0%';
  }

  if (emotion === 'angry') {
    rate = '+10%';
    pitch = char === 'villain' ? '-8Hz' : '+8Hz';
  } else if (emotion === 'shocked' || emotion === 'sweat') {
    rate = '+8%';
    pitch = '+8Hz';
  } else if (emotion === 'crying') {
    rate = '-6%';
    pitch = '-5Hz';
  }

  return { voice, fallbackVoice, pitch, rate };
}

async function runEdgeCommunicate(text, voice, pitch, rate) {
  const comm = new Communicate(text, { voice, pitch, rate });
  const chunks = [];
  for await (const msg of comm.stream()) {
    if (msg.type === 'audio' && msg.data) {
      chunks.push(Buffer.from(msg.data));
    }
  }
  if (chunks.length === 0) throw new Error('Empty Edge audio stream');
  return Buffer.concat(chunks);
}

async function synthesizeEdgeReliable(text, char = 'hero', emotion = 'normal') {
  const cleaned = polishDesiPhonetics(text) || 'Haan bhai';
  const { voice, fallbackVoice, pitch, rate } = getCharacterVoiceConfig(char, emotion);
  try {
    return await runEdgeCommunicate(cleaned, voice, pitch, rate);
  } catch {
    return await runEdgeCommunicate(cleaned, fallbackVoice, pitch, rate);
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
