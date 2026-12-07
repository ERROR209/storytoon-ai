const { Communicate } = require('edge-tts-universal');

function polishDesiPhonetics(text) {
  return String(text || '')
    .replace(/[^\x00-\x7F]/g, ' ')
    .replace(/\bsannata\b/gi, 'sannaata')
    .replace(/\bkhandan\b/gi, 'khaandaan')
    .replace(/\btune\b/gi, 'toone')
    .replace(/\bshana\b/gi, 'shaana')
    .replace(/\bdhajjiyan\b/gi, 'dhajjiyaan')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatTextForSarvam(rawText, emotion = 'normal') {
  let t = polishDesiPhonetics(rawText) || 'Haan bhai';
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
  let rate = '+3%';

  if (char === 'bro') { pitch = '+14Hz'; rate = '+9%'; }
  else if (char === 'villain') { pitch = '-14Hz'; rate = '-4%'; }
  else if (char === 'npc') { pitch = '-7Hz'; rate = '+1%'; }
  else if (char === 'gf') { voice = 'hi-IN-SwaraNeural'; pitch = '+6Hz'; rate = '+6%'; }
  else if (char === 'gf2') { voice = 'hi-IN-SwaraNeural'; pitch = '+11Hz'; rate = '+8%'; }
  else if (char === 'sister') { voice = 'hi-IN-SwaraNeural'; pitch = '+15Hz'; rate = '+10%'; }
  else if (char === 'mom') { voice = 'hi-IN-SwaraNeural'; pitch = '-9Hz'; rate = '-2%'; }
  else if (char === 'bhabhi') { voice = 'hi-IN-SwaraNeural'; pitch = '-3Hz'; rate = '+2%'; }

  if (emotion === 'angry') { rate = '+10%'; pitch = char === 'villain' ? '-10Hz' : '+7Hz'; }
  else if (emotion === 'shocked' || emotion === 'sweat') { rate = '+8%'; pitch = '+7Hz'; }
  else if (emotion === 'crying') { rate = '-7%'; pitch = '-5Hz'; }
  return { voice, pitch, rate };
}

async function runEdgeCommunicateWithTimeout(text, voice, pitch, rate, timeoutMs = 4500) {
  return new Promise(async (resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Edge TTS timeout')), timeoutMs);
    try {
      const comm = new Communicate(text, { voice, pitch, rate });
      const chunks = [];
      for await (const msg of comm.stream()) {
        if (msg.type === 'audio' && msg.data) chunks.push(Buffer.from(msg.data));
      }
      clearTimeout(timer);
      if (chunks.length === 0) return reject(new Error('Empty Edge audio stream'));
      resolve(Buffer.concat(chunks));
    } catch (err) {
      clearTimeout(timer);
      reject(err);
    }
  });
}

async function synthesizeGoogleHindiMirror(text) {
  const clean = String(text || '').trim().slice(0, 195);
  const urls = [
    `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=hi&q=${encodeURIComponent(clean)}`,
    `https://translate.google.com/translate_tts?ie=UTF-8&total=1&idx=0&textlen=${clean.length}&client=tw-ob&q=${encodeURIComponent(clean)}&tl=hi`
  ];
  for (const url of urls) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    try {
      const res = await fetch(url, {
        signal: ctrl.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
          'Referer': 'https://translate.google.com/'
        }
      });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 400) return buf;
    } catch {} finally {
      clearTimeout(timer);
    }
  }
  throw new Error('Free Hindi TTS mirrors unavailable');
}

async function synthesizeSarvamTTS(text, char = 'hero', emotion = 'normal', sarvamKey = '', ttsHindi = '') {
  if (!sarvamKey) throw new Error('Missing Sarvam API key');

  const fem = ['mom', 'bhabhi', 'gf', 'gf2', 'sister'].includes(char);
  const v3Map = {
    mom: 'pooja',
    bhabhi: 'kavya',
    sister: 'neha',
    gf: 'priya',
    gf2: 'ritu',
    hero: 'shubh',
    bro: 'aditya',
    villain: 'rahul',
    npc: 'amit'
  };

  const speaker = v3Map[char] || (fem ? 'priya' : 'shubh');
  let pace = char === 'bro' || char === 'sister' ? 1.07 : (char === 'villain' || char === 'mom' ? 0.94 : 1.01);
  if (emotion === 'angry') pace = Math.min(1.18, pace + 0.07);
  else if (emotion === 'crying') pace = Math.max(0.86, pace - 0.09);

  const spokenText = ((ttsHindi && ttsHindi.trim()) ? ttsHindi.trim() : formatTextForSarvam(text, emotion)).slice(0, 480);
  let lastErr = 'Sarvam bulbul:v3 failed';

  for (let attempt = 1; attempt <= 2; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(new Error('Sarvam API timeout')), 8000);
    try {
      const res = await fetch('https://api.sarvam.ai/text-to-speech', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'api-subscription-key': sarvamKey },
        signal: ctrl.signal,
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
      if (!res.ok) {
        lastErr = data.error?.message || data.detail || data.message || `Sarvam HTTP ${res.status}`;
        if (attempt < 2) await new Promise(r => setTimeout(r, 800));
        continue;
      }
      const b64 = data.audios && data.audios[0];
      if (b64) return { buffer: Buffer.from(b64, 'base64'), mime: 'audio/wav' };
    } catch (e) {
      lastErr = e.message;
      if (attempt < 2) await new Promise(r => setTimeout(r, 800));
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

    const spokenHindi = (ttsHindi && ttsHindi.trim()) ? ttsHindi.trim() : (polishDesiPhonetics(text.trim()) || 'Haan bhai');
    const { voice, pitch, rate } = getCharacterVoiceConfig(char, emotion);

    try {
      const buf = await runEdgeCommunicateWithTimeout(spokenHindi, voice, pitch, rate, 4500);
      res.setHeader('Content-Type', 'audio/mpeg');
      return res.status(200).send(buf);
    } catch {}

    const gBuf = await synthesizeGoogleHindiMirror(spokenHindi);
    res.setHeader('Content-Type', 'audio/mpeg');
    return res.status(200).send(gBuf);
  } catch (err) {
    return res.status(502).json({ error: err.message });
  }
};
