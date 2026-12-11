const http = require('http');
const { Communicate } = require('edge-tts-universal');

function getVoiceCfg(char = 'hero', emotion = 'normal') {
  const map = {
    hero:    { voice: 'hi-IN-MadhurNeural',  pitch: '+0Hz',  rate: '+4%' },
    bro:     { voice: 'en-IN-PrabhatNeural', pitch: '+8Hz',  rate: '+10%' },
    villain: { voice: 'hi-IN-MadhurNeural',  pitch: '-14Hz', rate: '-4%' },
    npc:     { voice: 'en-IN-PrabhatNeural', pitch: '-4Hz',  rate: '+2%' },
    gf:      { voice: 'hi-IN-SwaraNeural',   pitch: '+4Hz',  rate: '+6%' },
    gf2:     { voice: 'en-IN-NeerjaNeural',  pitch: '+8Hz',  rate: '+8%' },
    sister:  { voice: 'hi-IN-SwaraNeural',   pitch: '+12Hz', rate: '+11%' },
    mom:     { voice: 'hi-IN-SwaraNeural',   pitch: '-8Hz',  rate: '-3%' },
    bhabhi:  { voice: 'en-IN-NeerjaNeural',  pitch: '-2Hz',  rate: '+3%' }
  };
  const cfg = { ...(map[char] || map.hero) };
  let p = parseInt(cfg.pitch, 10) || 0;
  let r = parseInt(cfg.rate, 10) || 0;
  if (emotion === 'angry') { p += 4; r += 7; }
  else if (emotion === 'shocked' || emotion === 'sweat') { p += 7; r += 8; }
  else if (emotion === 'smug') { p += 2; r -= 2; }
  cfg.pitch = `${p >= 0 ? '+' : ''}${p}Hz`;
  cfg.rate = `${r >= 0 ? '+' : ''}${r}%`;
  return cfg;
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.writeHead(200); return res.end(); }
  if (req.method !== 'POST') { res.writeHead(404); return res.end(); }

  let body = '';
  req.on('data', c => body += c);
  req.on('end', async () => {
    try {
      const { text = '', ttsHindi = '', char = 'hero', emotion = 'normal' } = JSON.parse(body || '{}');
      const spoken = (ttsHindi && ttsHindi.trim()) ? ttsHindi.trim() : text.trim();
      const cfg = getVoiceCfg(char, emotion);
      const comm = new Communicate(spoken, { voice: cfg.voice, pitch: cfg.pitch, rate: cfg.rate });
      const chunks = [];
      for await (const msg of comm.stream()) {
        if (msg.type === 'audio' && msg.data) chunks.push(Buffer.from(msg.data));
      }
      const buf = Buffer.concat(chunks);
      res.writeHead(200, { 'Content-Type': 'audio/mpeg' });
      res.end(buf);
    } catch (err) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
  });
});

server.listen(5050, '127.0.0.1', () => {
  console.log('🎙️ Local Edge Neural TTS Server running on http://127.0.0.1:5050');
});
