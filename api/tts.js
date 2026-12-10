const { Communicate } = require('edge-tts-universal');

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function fixHinglishPronunciation(text) {
  return String(text || '')
    // Fix weird Devanagari transliterations heard in audio
    .replace(/ओन्स/g, 'वन्स')
    .replace(/\bones\b/gi, 'wans')
    .replace(/सटेप/g, 'स्टेप')
    .replace(/रिवॉल्यूशनिज़/g, 'रिवॉल्यूशनइज़')
    .replace(/सेंचुरीज़/g, 'सेंचुरीज़')
    // Common Hinglish phonetic fixes
    .replace(/\bsannata\b/gi, 'sannaata')
    .replace(/\bkhandan\b/gi, 'khaandaan')
    .replace(/\btune\b/gi, 'toone')
    .replace(/\bshana\b/gi, 'shaana')
    .replace(/\bdhajjiyan\b/gi, 'dhajjiyaan')
    .replace(/\s+/g, ' ')
    .trim();
}

function getCharacterActingProfile(char = 'hero', emotion = 'normal') {
  // Distinct vocal identities so Hero and Bro NEVER sound like the same person
  const profiles = {
    hero:    { voice: 'hi-IN-MadhurNeural', basePitch: -2, baseRate: 2,  volume: '+0%' },
    bro:     { voice: 'hi-IN-MadhurNeural', basePitch: 11, baseRate: 9,  volume: '+4%' },
    villain: { voice: 'hi-IN-MadhurNeural', basePitch: -14, baseRate: -5, volume: '+8%' },
    npc:     { voice: 'hi-IN-MadhurNeural', basePitch: -6, baseRate: 0,  volume: '+0%' },
    gf:      { voice: 'hi-IN-SwaraNeural',  basePitch: 5,  baseRate: 6,  volume: '+2%' },
    gf2:     { voice: 'hi-IN-SwaraNeural',  basePitch: 10, baseRate: 8,  volume: '+3%' },
    sister:  { voice: 'hi-IN-SwaraNeural',  basePitch: 14, baseRate: 10, volume: '+4%' },
    mom:     { voice: 'hi-IN-SwaraNeural',  basePitch: -8, baseRate: -3, volume: '+2%' },
    bhabhi:  { voice: 'hi-IN-SwaraNeural',  basePitch: -2, baseRate: 2,  volume: '+0%' }
  };

  const p = { ...(profiles[char] || profiles.hero) };
  let contour = '';

  switch (emotion) {
    case 'angry':
      p.baseRate += 8;
      p.basePitch += (char === 'villain' ? 2 : 6);
      p.volume = '+12%';
      contour = '(0%,+5Hz) (40%,+14Hz) (85%,+8Hz) (100%,-4Hz)';
      break;
    case 'smug': // Sarcasm & teasing punch
      p.baseRate -= 3;
      p.basePitch += 3;
      contour = '(0%,+2Hz) (35%,+10Hz) (70%,-6Hz) (100%,+8Hz)';
      break;
    case 'shocked':
    case 'sweat':
      p.baseRate += 9;
      p.basePitch += 9;
      p.volume = '+6%';
      contour = '(0%,+6Hz) (50%,+16Hz) (100%,+12Hz)';
      break;
    case 'curious':
    case 'thinking':
      p.baseRate -= 1;
      p.basePitch += 4;
      contour = '(0%,+0Hz) (60%,+4Hz) (95%,+12Hz)';
      break;
    case 'crying':
      p.baseRate -= 8;
      p.basePitch -= 5;
      p.volume = '-4%';
      contour = '(0%,-2Hz) (50%,-8Hz) (100%,-12Hz)';
      break;
    default:
      // Natural conversational wave instead of flat robotic line
      contour = char === 'bro'
        ? '(0%,+4Hz) (45%,+9Hz) (80%,+2Hz) (100%,+6Hz)'
        : '(0%,+0Hz) (50%,+4Hz) (85%,-3Hz) (100%,+2Hz)';
      break;
  }

  return {
    voice: p.voice,
    pitch: `${p.basePitch >= 0 ? '+' : ''}${p.basePitch}Hz`,
    rate: `${p.baseRate >= 0 ? '+' : ''}${p.baseRate}%`,
    volume: p.volume,
    contour
  };
}

function buildExpressiveSSML(rawText, char = 'hero', emotion = 'normal') {
  const { voice, pitch, rate, volume, contour } = getCharacterActingProfile(char, emotion);
  let safe = escapeXml(fixHinglishPronunciation(rawText));

  // Inject dramatic pauses before twist/contrast words & punctuation
  safe = safe
    .replace(/\.\.\./g, '<break time="480ms"/>')
    .replace(/\?!/g, '?!<break time="420ms"/>')
    .replace(/\?/g, '?<break time="320ms"/>')
    .replace(/!/g, '!<break time="300ms"/>')
    .replace(/,\s*/g, ', <break time="190ms"/>')
    .replace(/\s+(लेकिन|पर|मगर|तभी|अचानक|मतलब|असल में|ट्विस्ट|lekin|par|magar|tabhi|achanak|matlab|twist)\s+/gi,
      ' <break time="340ms"/><emphasis level="strong">$1</emphasis> ');

  // Emphasize punch words
  safe = safe.replace(/(बिल्कुल सही|सच में|क्या बात कर रहा है|एक मिनट|अच्छा सोच|सुनो|देखो|इम्पॉसिबल|असली गेम)/g,
    '<emphasis level="strong">$1</emphasis>');

  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="hi-IN">
    <voice name="${voice}">
      <prosody pitch="${pitch}" rate="${rate}" volume="${volume}" contour="${contour}">
        ${safe}
      </prosody>
    </voice>
  </speak>`;
}

async function runEdgeSSMLWithTimeout(ssml, plainFallback, cfg, timeoutMs = 5500) {
  return new Promise(async (resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Edge TTS timeout')), timeoutMs);
    try {
      // Try full expressive SSML first
      const comm = new Communicate(ssml, { voice: cfg.voice });
      const chunks = [];
      for await (const msg of comm.stream()) {
        if (msg.type === 'audio' && msg.data) chunks.push(Buffer.from(msg.data));
      }
      if (chunks.length > 0) {
        clearTimeout(timer);
        return resolve(Buffer.concat(chunks));
      }
    } catch {}

    // Fallback to plain text with prosody options if SSML is rejected
    try {
      const comm2 = new Communicate(plainFallback, {
        voice: cfg.voice,
        pitch: cfg.pitch,
        rate: cfg.rate
      });
      const chunks2 = [];
      for await (const msg of comm2.stream()) {
        if (msg.type === 'audio' && msg.data) chunks2.push(Buffer.from(msg.data));
      }
      clearTimeout(timer);
      if (chunks2.length === 0) return reject(new Error('Empty Edge audio stream'));
      resolve(Buffer.concat(chunks2));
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
  let pace = char === 'bro' || char === 'sister' ? 1.08 : (char === 'villain' || char === 'mom' ? 0.93 : 1.0);
  if (emotion === 'angry') pace = Math.min(1.18, pace + 0.08);
  else if (emotion === 'smug') pace = Math.max(0.90, pace - 0.05);
  else if (emotion === 'crying') pace = Math.max(0.85, pace - 0.10);

  const rawSpoken = (ttsHindi && ttsHindi.trim()) ? ttsHindi.trim() : text;
  const spokenText = fixHinglishPronunciation(rawSpoken)
    .replace(/\s+(लेकिन|पर|मगर|तभी|अचानक|मतलब|lekin|par|magar|tabhi)\s+/gi, '... $1 ')
    .slice(0, 480);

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

    const baseLine = (ttsHindi && ttsHindi.trim()) ? ttsHindi.trim() : text.trim();
    const cleanedLine = fixHinglishPronunciation(baseLine);
    const cfg = getCharacterActingProfile(char, emotion);
    const ssml = buildExpressiveSSML(cleanedLine, char, emotion);

    try {
      const buf = await runEdgeSSMLWithTimeout(ssml, cleanedLine, cfg, 5500);
      res.setHeader('Content-Type', 'audio/mpeg');
      return res.status(200).send(buf);
    } catch {}

    const gBuf = await synthesizeGoogleHindiMirror(cleanedLine);
    res.setHeader('Content-Type', 'audio/mpeg');
    return res.status(200).send(gBuf);
  } catch (err) {
    return res.status(502).json({ error: err.message });
  }
};
