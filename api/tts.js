function fixHinglishPronunciation(text) {
  return String(text || '')
    .replace(/स्पेसिटाइम/g, 'spacetime')
    .replace(/\bexam\b/gi, 'exam')
    .replace(/\btopper\b/gi, 'topper')
    .replace(/\bsyllabus\b/gi, 'syllabus')
    .replace(/\bnotes\b/gi, 'notes')
    .replace(/\bresult\b/gi, 'result')
    .replace(/\btune\b/gi, 'toone')
    .replace(/\s+/g, ' ')
    .trim();
}

function isFemaleRole(char = 'hero') {
  return ['mom', 'bhabhi', 'gf', 'gf2', 'sister'].includes(char);
}

function splitIntoSafeChunks(text, maxLen = 180) {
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

// 1. StreamElements Polly Neural/Standard Male & Female Voices (Zero API Key, Zero 403)
async function fetchStreamElementsTTS(romanText, char = 'hero') {
  // Distinct Real Male & Female Voices:
  // hero -> Russell / Brian (Crisp Male), bro -> Joey / Matthew (Young Energetic Male),
  // villain -> Geraint / Hans (Deep Male), gf/sister -> Aditi / Raveena (Indian Female), mom -> Kimberly
  const voiceMap = {
    hero:    'Matthew',
    bro:     'Joey',
    villain: 'Russell',
    npc:     'Brian',
    gf:      'Aditi',
    gf2:     'Raveena',
    sister:  'Amy',
    mom:     'Kimberly',
    bhabhi:  'Raveena'
  };
  const voice = voiceMap[char] || 'Matthew';
  const chunks = splitIntoSafeChunks(romanText, 185);
  const bufs = [];

  for (const ch of chunks) {
    const url = `https://api.streamelements.com/kappa/v2/speech?voice=${encodeURIComponent(voice)}&text=${encodeURIComponent(ch)}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    try {
      const res = await fetch(url, {
        signal: ctrl.signal,
        headers: { 'User-Agent': 'Mozilla/5.0' }
      });
      if (!res.ok) throw new Error(`SE HTTP ${res.status}`);
      const b = Buffer.from(await res.arrayBuffer());
      if (b.length < 400) throw new Error('SE empty audio');
      bufs.push(b);
    } finally {
      clearTimeout(timer);
    }
  }
  return Buffer.concat(bufs);
}

// 2. Unlimited Google Fallback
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

    // Use Roman Hinglish `text` for multi-actor Male/Female voices (Matthew, Joey, Russell, Aditi, Raveena)
    const romanLine = fixHinglishPronunciation(text.trim());
    try {
      const seBuf = await fetchStreamElementsTTS(romanLine, char);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('X-Voice-Source', 'streamelements-multiactor');
      return res.status(200).send(seBuf);
    } catch {}

    const baseLine = (ttsHindi && ttsHindi.trim()) ? ttsHindi.trim() : text.trim();
    const fbBuf = await fetchGoogleFallbackBuffer(baseLine, char);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('X-Voice-Source', 'google-fallback');
    return res.status(200).send(fbBuf);
  } catch (err) {
    return res.status(502).json({ error: err.message });
  }
};
