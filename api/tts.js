const { Communicate } = require('edge-tts-universal');

function polishDesiPhonetics(text) {
  return String(text || "")
    .replace(/[^\x00-\x7F]/g, " ")
    .replace(/\bsannata\b/gi, "sannaata")
    .replace(/\bkhandan\b/gi, "khaandaan")
    .replace(/\btune\b/gi, "toone")
    .replace(/\bshana\b/gi, "shaana")
    .replace(/\bdhajjiyan\b/gi, "dhajjiyaan")
    .replace(/\s+/g, " ")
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
  else if (char === 'gf2') { voice = 'hi-IN-SwaraNeural'; pitch = '+9Hz'; rate = '+8%'; }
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

  const fem = ['mom', 'bhabhi', 'gf', 'gf2', 'sister'].includes(char);
  const v3Speaker = fem ? (char === 'mom' ? 'pooja' : (char === 'sister' ? 'neha' : 'priya')) : (char === 'bro' ? 'aditya' : (char === 'villain' ? 'rahul' : 'shubh'));
  const v2Speaker = fem ? (char === 'mom' || char === 'bhabhi' ? 'manisha' : 'anushka') : (char === 'bro' ? 'karun' : (char === 'villain' ? 'hitesh' : 'abhilash'));

  let pace = char === 'bro' || char === 'sister' ? 1.08 : (char === 'villain' || char === 'mom' ? 0.94 : 1.02);
  if (emotion === 'angry') pace = Math.min(1.2, pace + 0.08);
  else if (emotion === 'crying') pace = Math.max(0.85, pace - 0.1);

  const spokenText = ((ttsHindi && ttsHindi.trim()) ? ttsHindi.trim() : formatTextForSarvam(text, emotion)).slice(0, 480);
  let lastErr = 'Sarvam TTS failed';

  const attempts = [
    {
      model: 'bulbul:v3',
      inputs: [spokenText],
      target_language_code: 'hi-IN',
      speaker: v3Speaker,
      pace,
      speech_sample_rate: 24000,
      enable_preprocessing: true
    },
    {
      model: 'bulbul:v2',
      inputs: [spokenText],
      target_language_code: 'hi-IN',
      speaker: v2Speaker,
      pace,
      loudness: 1.25,
      speech_sample_rate: 24000,
      enable_preprocessing: true
    }
  ];

  for (const body of attempts) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 14000);
    try {
      const res = await fetch('https://api.sarvam.ai/text-to-speech', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'api-subscription-key': sarvamKey },
        signal: ctrl.signal,
        body: JSON.stringify(body)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        lastErr = data.error?.message || data.detail || data.message || `Sarvam HTTP ${res.status}`;
        continue;
      }
      const b64 = data.audios && data.audios[0];
      if (b64) return { buffer: Buffer.from(b64, 'base64'), mime: 'audio/wav' };
    } catch (e) {
      lastErr = e.message;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(lastErr);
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
