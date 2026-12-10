const { Communicate } = require('edge-tts-universal');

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

function getCharacterVoiceConfig(char = 'hero', emotion = 'normal') {
  // Distinct primary + backup neural voices per character (NEVER falls back to female for male roles!)
  const map = {
    hero:    { voice: 'hi-IN-MadhurNeural',  backupVoice: 'en-IN-PrabhatNeural', pitch: '+0Hz',  rate: '+2%' },
    bro:     { voice: 'en-IN-PrabhatNeural', backupVoice: 'hi-IN-MadhurNeural',  pitch: '+14Hz', rate: '+9%' },
    villain: { voice: 'hi-IN-MadhurNeural',  backupVoice: 'en-IN-PrabhatNeural', pitch: '-16Hz', rate: '-6%' },
    npc:     { voice: 'en-IN-PrabhatNeural', backupVoice: 'hi-IN-MadhurNeural',  pitch: '-6Hz',  rate: '+0%' },
    gf:      { voice: 'hi-IN-SwaraNeural',   backupVoice: 'en-IN-NeerjaNeural',  pitch: '+6Hz',  rate: '+5%' },
    gf2:     { voice: 'en-IN-NeerjaNeural',  backupVoice: 'hi-IN-SwaraNeural',   pitch: '+10Hz', rate: '+7%' },
    sister:  { voice: 'hi-IN-SwaraNeural',   backupVoice: 'en-IN-NeerjaNeural',  pitch: '+15Hz', rate: '+10%' },
    mom:     { voice: 'hi-IN-SwaraNeural',   backupVoice: 'en-IN-NeerjaNeural',  pitch: '-9Hz',  rate: '-4%' },
    bhabhi:  { voice: 'en-IN-NeerjaNeural',  backupVoice: 'hi-IN-SwaraNeural',   pitch: '-2Hz',  rate: '+2%' }
  };

  const base = { ...(map[char] || map.hero) };
  let pitchNum = parseInt(base.pitch, 10) || 0;
  let rateNum = parseInt(base.rate, 10) || 0;

  if (emotion === 'angry') { pitchNum += 4; rateNum += 8; }
  else if (emotion === 'shocked' || emotion === 'sweat') { pitchNum += 8; rateNum += 9; }
  else if (emotion === 'smug') { pitchNum += 2; rateNum -= 3; }
  else if (emotion === 'crying') { pitchNum -= 5; rateNum -= 8; }

  return {
    voice: base.voice,
    backupVoice: base.backupVoice,
    pitch: `${pitchNum >= 0 ? '+' : ''}${pitchNum}Hz`,
    rate: `${rateNum >= 0 ? '+' : ''}${rateNum}%`
  };
}

async function runEdgePlain(text, voice, pitch, rate, timeoutMs = 6500) {
  return new Promise(async (resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Edge TTS timeout')), timeoutMs);
    try {
      const comm = new Communicate(text, { voice, pitch, rate });
      const chunks = [];
      for await (const msg of comm.stream()) {
        if (msg.type === 'audio' && msg.data) chunks.push(Buffer.from(msg.data));
      }
      clearTimeout(timer);
      if (chunks.length === 0) return reject(new Error('Empty audio stream'));
      resolve(Buffer.concat(chunks));
    } catch (err) {
      clearTimeout(timer);
      reject(err);
    }
  });
}

async function synthesizeSarvamTTS(text, char = 'hero', emotion = 'normal', sarvamKey = '', ttsHindi = '') {
  if (!sarvamKey) throw new Error('Missing Sarvam API key');
  const fem = ['mom', 'bhabhi', 'gf', 'gf2', 'sister'].includes(char);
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
    const cfg = getCharacterVoiceConfig(char, emotion);

    // 1. Primary gender-locked neural voice
    try {
      const buf = await runEdgePlain(cleanedLine, cfg.voice, cfg.pitch, cfg.rate, 6500);
      res.setHeader('Content-Type', 'audio/mpeg');
      return res.status(200).send(buf);
    } catch {}

    // 2. Same-gender backup neural voice (NEVER switches male to female!)
    const backupBuf = await runEdgePlain(cleanedLine, cfg.backupVoice, cfg.pitch, cfg.rate, 6500);
    res.setHeader('Content-Type', 'audio/mpeg');
    return res.status(200).send(backupBuf);
  } catch (err) {
    return res.status(502).json({ error: err.message });
  }
};
