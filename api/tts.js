function fixHinglishPronunciation(text) {
  return String(text || '')
    .replace(/स्पेसिटाइम/g, 'स्पेस टाइम')
    .replace(/\bspacetime\b/gi, 'स्पेस टाइम')
    .replace(/\beinstein\b/gi, 'आइंस्टाइन')
    .replace(/\brelativity\b/gi, 'रिलेटिविटी')
    .replace(/\bevent horizon\b/gi, 'इवेंट होराइज़न')
    .replace(/\bblack hole\b/gi, 'ब्लैक होल')
    .replace(/\bsupermassive\b/gi, 'सुपरमैसिव')
    .replace(/\bgravity\b/gi, 'ग्रेविटी')
    .replace(/\bgeneral\b/gi, 'जनरल')
    .replace(/ओन्स/g, 'वन्स')
    .replace(/\bones\b/gi, 'wans')
    .replace(/सटेप/g, 'स्टेप')
    .replace(/\bsannata\b/gi, 'sannaata')
    .replace(/\bkhandan\b/gi, 'khaandaan')
    .replace(/\btune\b/gi, 'toone')
    .replace(/\s+/g, ' ')
    .trim();
}

function isFemaleRole(char = 'hero') {
  return ['mom', 'bhabhi', 'gf', 'gf2', 'sister'].includes(char);
}

// Split long text into <=180 char chunks on punctuation so free TTS never truncates or fails
function splitIntoSafeChunks(text, maxLen = 180) {
  const clean = String(text || '').trim();
  if (clean.length <= maxLen) return [clean];
  const parts = clean.split(/(?<=[।?!.,])\s+/);
  const chunks = [];
  let cur = '';
  for (const p of parts) {
    if ((cur + ' ' + p).trim().length <= maxLen) {
      cur = (cur + ' ' + p).trim();
    } else {
      if (cur) chunks.push(cur);
      if (p.length <= maxLen) {
        cur = p;
      } else {
        for (let i = 0; i < p.length; i += maxLen) {
          chunks.push(p.slice(i, i + maxLen));
        }
        cur = '';
      }
    }
  }
  if (cur) chunks.push(cur);
  return chunks.filter(Boolean);
}

async function fetchSingleTTSChunk(chunkText, lang = 'hi') {
  const urls = [
    `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=${lang}&q=${encodeURIComponent(chunkText)}`,
    `https://translate.google.com/translate_tts?ie=UTF-8&total=1&idx=0&textlen=${chunkText.length}&client=tw-ob&q=${encodeURIComponent(chunkText)}&tl=${lang}`
  ];
  for (const url of urls) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    try {
      const res = await fetch(url, {
        signal: ctrl.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
          'Referer': 'https://translate.google.com/'
        }
      });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 350) return buf;
    } catch {} finally {
      clearTimeout(timer);
    }
  }
  throw new Error('TTS chunk mirror busy');
}

async function synthesizeUnlimitedHindiTTS(text, char = 'hero') {
  const chunks = splitIntoSafeChunks(text, 175);
  // Use 'hi' for Hindi/Devanagari and 'en-IN' for Bro/NPC when Hinglish-heavy for natural contrast
  const lang = (char === 'bro' && !/[\u0900-\u097F]/.test(text)) ? 'en-IN' : 'hi';
  const buffers = [];
  for (const ch of chunks) {
    const b = await fetchSingleTTSChunk(ch, lang);
    buffers.push(b);
  }
  return Buffer.concat(buffers);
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
  else if (emotion === 'smug') pace = Math.max(0.90, pace - 0.05);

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
    const mp3Buf = await synthesizeUnlimitedHindiTTS(cleanedLine, char);
    res.setHeader('Content-Type', 'audio/mpeg');
    return res.status(200).send(mp3Buf);
  } catch (err) {
    return res.status(502).json({ error: err.message });
  }
};
