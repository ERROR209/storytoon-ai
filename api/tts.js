const { Communicate } = require('edge-tts-universal');

function fixHinglishPronunciation(text) {
  return String(text || '')
    .replace(/स्पेसिटाइम/g, 'स्पेस टाइम')
    .replace(/\bspacetime\b/gi, 'स्पेस टाइम')
    .replace(/\beinstein\b/gi, 'आइंस्टाइन')
    .replace(/\brelativity\b/gi, 'रिलेटिविटी')
    .replace(/\bevent horizon\b/gi, 'इवेंट होराइज़न')
    .replace(/\bblack hole\b/gi, 'ब्लैक होल')
    .replace(/\bgravity\b/gi, 'ग्रेविटी')
    .replace(/\bexam\b/gi, 'एग्ज़ाम')
    .replace(/\btopper\b/gi, 'टॉपर')
    .replace(/\bsyllabus\b/gi, 'सिलेबस')
    .replace(/\bnotes\b/gi, 'नोट्स')
    .replace(/\bresult\b/gi, 'रिज़ल्ट')
    .replace(/\btune\b/gi, 'toone')
    .replace(/\s+/g, ' ')
    .trim();
}

function isFemaleRole(char = 'hero') {
  return ['mom', 'bhabhi', 'gf', 'gf2', 'sister'].includes(char);
}

function getCharacterVoiceConfig(char = 'hero', emotion = 'normal') {
  const map = {
    hero:    { voice: 'hi-IN-MadhurNeural',  backup: 'en-IN-PrabhatNeural', pitch: '+0Hz',  rate: '+4%' },
    bro:     { voice: 'en-IN-PrabhatNeural', backup: 'hi-IN-MadhurNeural',  pitch: '+8Hz',  rate: '+10%' },
    villain: { voice: 'hi-IN-MadhurNeural',  backup: 'en-IN-PrabhatNeural', pitch: '-14Hz', rate: '-4%' },
    npc:     { voice: 'en-IN-PrabhatNeural', backup: 'hi-IN-MadhurNeural',  pitch: '-4Hz',  rate: '+2%' },
    gf:      { voice: 'hi-IN-SwaraNeural',   backup: 'en-IN-NeerjaNeural',  pitch: '+4Hz',  rate: '+6%' },
    gf2:     { voice: 'en-IN-NeerjaNeural',  backup: 'hi-IN-SwaraNeural',   pitch: '+8Hz',  rate: '+8%' },
    sister:  { voice: 'hi-IN-SwaraNeural',   backup: 'en-IN-NeerjaNeural',  pitch: '+12Hz', rate: '+11%' },
    mom:     { voice: 'hi-IN-SwaraNeural',   backup: 'en-IN-NeerjaNeural',  pitch: '-8Hz',  rate: '-3%' },
    bhabhi:  { voice: 'en-IN-NeerjaNeural',  backup: 'hi-IN-SwaraNeural',   pitch: '-2Hz',  rate: '+3%' }
  };
  const base = { ...(map[char] || map.hero) };
  let p = parseInt(base.pitch, 10) || 0;
  let r = parseInt(base.rate, 10) || 0;
  if (emotion === 'angry') { p += 4; r += 7; }
  else if (emotion === 'shocked' || emotion === 'sweat') { p += 7; r += 8; }
  else if (emotion === 'smug') { p += 2; r -= 2; }
  else if (emotion === 'crying') { p -= 4; r -= 7; }
  return {
    voice: base.voice,
    backup: base.backup,
    pitch: `${p >= 0 ? '+' : ''}${p}Hz`,
    rate: `${r >= 0 ? '+' : ''}${r}%`
  };
}

async function runEdgeNeural(text, voice, pitch, rate, timeoutMs = 4500) {
  return new Promise(async (resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Edge timeout')), timeoutMs);
    try {
      const comm = new Communicate(text, { voice, pitch, rate });
      const chunks = [];
      for await (const msg of comm.stream()) {
        if (msg.type === 'audio' && msg.data) chunks.push(Buffer.from(msg.data));
      }
      clearTimeout(timer);
      if (!chunks.length) return reject(new Error('Empty Edge audio'));
      resolve(Buffer.concat(chunks));
    } catch (err) {
      clearTimeout(timer);
      reject(err);
    }
  });
}

function splitIntoSafeChunks(text, maxLen = 175) {
  const clean = String(text || '').trim();
  if (clean.length <= maxLen) return [clean];
  const parts = clean.split(/(?<=[।?!.,])\s+/);
  const chunks = [];
  let cur = '';
  for (const p of parts) {
    if ((cur + ' ' + p).trim().length <= maxLen) cur = (cur + ' ' + p).trim();
    else {
      if (cur) chunks.push(cur);
      cur = p.length <= maxLen ? p : p.slice(0, maxLen);
    }
  }
  if (cur) chunks.push(cur);
  return chunks.filter(Boolean);
}

async function fetchGoogleFallbackBuffer(text, char = 'hero') {
  const chunks = splitIntoSafeChunks(text, 175);
  const lang = (char === 'bro' || char === 'npc' || char === 'gf2') ? 'en-IN' : 'hi';
  const bufs = [];
  for (const ch of chunks) {
    const url = `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=${lang}&q=${encodeURIComponent(ch)}`;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4500);
    try {
      const res = await fetch(url, {
        signal: ctrl.signal,
        headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://translate.google.com/' }
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const b = Buffer.from(await res.arrayBuffer());
      if (b.length > 300) bufs.push(b);
    } finally {
      clearTimeout(t);
    }
  }
  if (!bufs.length) throw new Error('Fallback TTS empty');
  return Buffer.concat(bufs);
}

async function synthesizeSarvamTTS(text, char = 'hero', emotion = 'normal', sarvamKey = '', ttsHindi = '') {
  if (!sarvamKey) throw new Error('Missing Sarvam API key');
  const fem = isFemaleRole(char);
  const v3Map = {
    mom: 'pooja', bhabhi: 'kavya', sister: 'neha', gf: 'priya', gf2: 'ritu',
    hero: 'shubh', bro: 'aditya', villain: 'rahul', npc: 'amit'
  };
  const speaker = v3Map[char] || (fem ? 'priya' : 'shubh');
  let pace = (char === 'bro' || char === 'sister') ? 1.08 : (char === 'villain' || char === 'mom' ? 0.93 : 1.0);
  if (emotion === 'angry') pace = Math.min(1.18, pace + 0.08);
  const rawSpoken = (ttsHindi && ttsHindi.trim()) ? ttsHindi.trim() : text;
  const spokenText = fixHinglishPronunciation(rawSpoken).slice(0, 480);

  const res = await fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'api-subscription-key': sarvamKey },
    body: JSON.stringify({
      model: 'bulbul:v3',
      text: spokenText,
      target_language_code: 'hi-IN',
      speaker,
      pace,
      speech_sample_rate: 24000
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error?.message || `Sarvam HTTP ${res.status}`);
  const b64 = data.audios && data.audios[0];
  if (!b64) throw new Error('Sarvam empty audio');
  return { buffer: Buffer.from(b64, 'base64'), mime: 'audio/wav' };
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

    const baseLine = (ttsHindi && ttsHindi.trim()) ? ttsHindi.trim() : text.trim();
    const cleanedLine = fixHinglishPronunciation(baseLine);
    const cfg = getCharacterVoiceConfig(char, emotion);

    // 1. Real Microsoft Edge Neural Male/Female Voice (Madhur / Prabhat / Swara / Neerja)
    try {
      const buf = await runEdgeNeural(cleanedLine, cfg.voice, cfg.pitch, cfg.rate, 4500);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('X-Voice-Source', 'edge-neural');
      return res.status(200).send(buf);
    } catch {}

    // 2. Same-Gender Backup Neural Voice
    try {
      const buf2 = await runEdgeNeural(cleanedLine, cfg.backup, cfg.pitch, cfg.rate, 4000);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('X-Voice-Source', 'edge-backup');
      return res.status(200).send(buf2);
    } catch {}

    // 3. Unlimited Google Fallback (clean natural speech without heavy distortion)
    const fbBuf = await fetchGoogleFallbackBuffer(cleanedLine, char);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('X-Voice-Source', 'google-fallback');
    return res.status(200).send(fbBuf);
  } catch (err) {
    return res.status(502).json({ error: err.message });
  }
};
