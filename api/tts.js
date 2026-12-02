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
    .replace(/\bchomu\b/gi, 'chomoo')
    .replace(/\bdidi\b/gi, 'deedee')
    .replace(/\bbehen\b/gi, 'behan')
    .replace(/\bbhabhi\b/gi, 'bhaabhee')
    .replace(/\btune\b/gi, 'tooney')
    .replace(/\btujhe\b/gi, 'tujhey')
    .replace(/\bkyun\b/gi, 'kyoon')
    .replace(/\bkyu\b/gi, 'kyoo')
    .replace(/\bdaamaad\b/gi, 'damaad')
    .replace(/\bsannata\b/gi, 'sannaataa')
    .replace(/\bkhandan\b/gi, 'khaandaan')
    .replace(/\bshakal\b/gi, 'shakl')
    .replace(/\bizzat\b/gi, 'izz-zat')
    .replace(/\bbeizzati\b/gi, 'bay-izzatee')
    .replace(/\saukaat\b/gi, 'aukaat')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatTextForSarvam(rawText, emotion = 'normal') {
  let t = polishDesiPhonetics(rawText) || 'Haan bhai';
  // Add natural breathing & dramatic pauses so Sarvam doesn't rush sentences
  t = t
    .replace(/\s+(lekin|par|magar|tabhi|achanak|aur)\s+/gi, '... $1 ')
    .replace(/,\s*/g, ', ')
    .replace(/\s+-\s+/g, '... ');

  if (emotion === 'angry' && !/[!?]$/.test(t)) t += '!';
  else if (emotion === 'shocked' && !/[!?]$/.test(t)) t += '?!';
  else if (emotion === 'crying' && !/[.!?]$/.test(t)) t += '...';
  return t;
}

function getCharacterVoiceConfig(char = 'hero', emotion = 'normal') {
  let voice = 'hi-IN-MadhurNeural';
  let pitch = '+0Hz';
  let rate = '+4%';
  if (char === 'bro') { pitch = '+12Hz'; rate = '+10%'; }
  else if (char === 'villain') { pitch = '-12Hz'; rate = '-4%'; }
  else if (char === 'gf') { voice = 'hi-IN-SwaraNeural'; pitch = '+5Hz'; rate = '+6%'; }
  else if (char === 'sister') { voice = 'hi-IN-SwaraNeural'; pitch = '+14Hz'; rate = '+10%'; }
  else if (char === 'mom') { voice = 'hi-IN-SwaraNeural'; pitch = '-8Hz'; rate = '-2%'; }
  else if (char === 'bhabhi') { voice = 'hi-IN-SwaraNeural'; pitch = '-2Hz'; rate = '+2%'; }

  if (emotion === 'angry') { rate = '+11%'; pitch = char === 'villain' ? '-8Hz' : '+8Hz'; }
  else if (emotion === 'shocked' || emotion === 'sweat') { rate = '+9%'; pitch = '+8Hz'; }
  else if (emotion === 'crying') { rate = '-7%'; pitch = '-5Hz'; }
  return { voice, pitch, rate };
}

async function runEdgeCommunicate(text, voice, pitch, rate) {
  const comm = new Communicate(text, { voice, pitch, rate });
  const chunks = [];
  for await (const msg of comm.stream()) {
    if (msg.type === 'audio' && msg.data) chunks.push(Buffer.from(msg.data));
  }
  if (chunks.length === 0) throw new Error('Empty Edge audio stream');
  return Buffer.concat(chunks);
}

async function synthesizeGoogleHindiMirror(text) {
  const clean = text.slice(0, 195);
  const urls = [
    `https://translate.google.com/translate_tts?ie=UTF-8&total=1&idx=0&textlen=${clean.length}&client=tw-ob&q=${encodeURIComponent(clean)}&tl=hi`,
    `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=hi&q=${encodeURIComponent(clean)}`
  ];
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
          'Referer': 'https://translate.google.com/'
        }
      });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 400) return buf;
    } catch {}
  }
  throw new Error('All free Hindi TTS mirrors blocked on this IP');
}

async function synthesizeSarvamTTS(text, char = 'hero', emotion = 'normal', sarvamKey = '', ttsHindi = '') {
  if (!sarvamKey) throw new Error('Missing Sarvam API key');

  // Distinct character casting so Mom, GF, Hero, Bro & Villain sound completely different
  const v3Profiles = {
    hero:    { speaker: 'shubh',  pace: 1.03, temp: 0.65 },
    bro:     { speaker: 'aditya', pace: 1.10, temp: 0.72 },
    villain: { speaker: 'rahul',  pace: 0.94, temp: 0.62 },
    npc:     { speaker: 'amit',   pace: 1.00, temp: 0.60 },
    gf:      { speaker: 'priya',  pace: 1.06, temp: 0.70 },
    sister:  { speaker: 'neha',   pace: 1.11, temp: 0.72 },
    mom:     { speaker: 'pooja',  pace: 0.92, temp: 0.64 },
    bhabhi:  { speaker: 'kavya',  pace: 0.98, temp: 0.68 }
  };
  const v2Speakers = { hero: 'abhilash', bro: 'karun', villain: 'hitesh', npc: 'abhilash', gf: 'anushka', sister: 'vidya', mom: 'manisha', bhabhi: 'manisha' };

  const prof = v3Profiles[char] || v3Profiles.hero;
  let pace = prof.pace;
  let temperature = prof.temp;

  if (emotion === 'angry') { pace = Math.min(1.22, pace + 0.09); temperature = 0.78; }
  else if (emotion === 'shocked' || emotion === 'sweat') { pace = Math.min(1.20, pace + 0.07); temperature = 0.75; }
  else if (emotion === 'crying') { pace = Math.max(0.84, pace - 0.10); temperature = 0.60; }
  else if (emotion === 'smug') { pace = Math.max(0.90, pace - 0.03); temperature = 0.74; }

  // Prefer Devanagari Hindi script if Writer supplied it for native accent, else tuned phonetic Hinglish
  const spokenText = (ttsHindi && ttsHindi.trim())
    ? ttsHindi.trim()
    : formatTextForSarvam(text, emotion);

  for (const model of ['bulbul:v3', 'bulbul:v2']) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      const body = model === 'bulbul:v3'
        ? {
            text: spokenText,
            target_language_code: 'hi-IN',
            speaker: prof.speaker,
            pace,
            temperature,
            speech_sample_rate: 24000,
            enable_preprocessing: true,
            model: 'bulbul:v3'
          }
        : {
            inputs: [spokenText],
            target_language_code: 'hi-IN',
            speaker: v2Speakers[char] || 'abhilash',
            pace,
            loudness: 1.25,
            speech_sample_rate: 24000,
            enable_preprocessing: true,
            model: 'bulbul:v2'
          };

      const res = await fetch('https://api.sarvam.ai/text-to-speech', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'api-subscription-key': sarvamKey },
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
    const { text, ttsHindi = '', char = 'hero', emotion = 'normal', provider = 'neural', sarvamKey = '' } = req.body || {};
    if (!text || !text.trim()) return res.status(400).json({ error: 'Missing text' });

    if (provider === 'sarvam') {
      const out = await synthesizeSarvamTTS(text.trim(), char, emotion, sarvamKey, ttsHindi);
      res.setHeader('Content-Type', out.mime);
      return res.status(200).send(out.buffer);
    }

    const cleaned = polishDesiPhonetics(text.trim()) || 'Haan bhai';
    const { voice, pitch, rate } = getCharacterVoiceConfig(char, emotion);

    try {
      const buf = await runEdgeCommunicate(cleaned, voice, pitch, rate);
      res.setHeader('Content-Type', 'audio/mpeg');
      return res.status(200).send(buf);
    } catch {}

    if (sarvamKey && sarvamKey.trim()) {
      try {
        const out = await synthesizeSarvamTTS(text.trim(), char, emotion, sarvamKey.trim(), ttsHindi);
        res.setHeader('Content-Type', out.mime);
        return res.status(200).send(out.buffer);
      } catch {}
    }

    const gBuf = await synthesizeGoogleHindiMirror(cleaned);
    res.setHeader('Content-Type', 'audio/mpeg');
    return res.status(200).send(gBuf);
  } catch (err) {
    return res.status(502).json({ error: err.message });
  }
};
