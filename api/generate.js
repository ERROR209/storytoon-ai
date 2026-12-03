function safeParseJSON(str) {
  const clean = str
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/,\s*([}\]])/g, '$1')
    .replace(/([{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":');
  try { return JSON.parse(clean); } catch {}
  // Salvage truncated JSON array if model hit output token limit
  const firstArr = clean.indexOf('[');
  if (firstArr !== -1) {
    let sub = clean.slice(firstArr);
    while (sub.lastIndexOf('}') > 0) {
      sub = sub.slice(0, sub.lastIndexOf('}') + 1).replace(/,\s*$/, '');
      try { return JSON.parse(sub + ']'); } catch {}
      try { return JSON.parse(sub + ']}'); } catch {}
      sub = sub.slice(0, -1);
    }
  }
  return JSON.parse(clean);
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const { action = 'text', geminiKey = '', sarvamKey = '', prompt = '', temp = 0.85, expectObject = false, payload = null } = req.body || {};
    const keys = String(geminiKey).split(',').map(k => k.trim()).filter(Boolean);

    // ACTION 1: Gemini Multi-Speaker TTS via Vercel US Server
    if (action === 'tts') {
      if (!keys.length) return res.status(400).json({ error: 'Missing Gemini API key' });
      let lastErr = 'Gemini TTS failed';
      for (const key of keys) {
        try {
          const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${encodeURIComponent(key)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          const d = await r.json();
          if (!r.ok) { lastErr = d.error?.message || `HTTP ${r.status}`; continue; }
          const b64 = d.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
          if (b64) return res.status(200).json({ audioBase64: b64 });
        } catch (e) { lastErr = e.message; }
      }
      return res.status(502).json({ error: lastErr });
    }

    // ACTION 2: Script / DOP Generation via Vercel Server (Bypasses Mobile IP Geo-Block)
    const openCh = expectObject ? '{' : '[';
    const closeCh = expectObject ? '}' : ']';
    let lastErr = 'No valid API key';

    for (const key of keys) {
      try {
        const listRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`);
        const listData = await listRes.json();
        if (!listRes.ok) { lastErr = listData.error?.message || `HTTP ${listRes.status}`; continue; }

        const models = (listData.models || [])
          .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
          .map(m => m.name.replace('models/', ''))
          .filter(n => !n.includes('tts') && !n.includes('image') && !n.includes('audio') && !n.includes('embedding') && !n.includes('1.5') && !n.includes('2.0'))
          .sort((a, b) => {
            const score = (n) => (n === 'gemini-2.5-flash' ? 30 : (n.includes('2.5-flash') && !n.includes('lite') ? 20 : (n.includes('flash') ? 10 : 0)));
            return score(b) - score(a);
          });

        for (const model of models) {
          const genRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { responseMimeType: 'application/json', temperature: temp, maxOutputTokens: 8192 }
            })
          });
          const genData = await genRes.json();
          if (!genRes.ok) { lastErr = genData.error?.message || `HTTP ${genRes.status}`; continue; }
          const raw = genData.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const sIdx = raw.indexOf(openCh), eIdx = raw.lastIndexOf(closeCh);
          if (sIdx !== -1) {
            const slice = (eIdx > sIdx) ? raw.slice(sIdx, eIdx + 1) : raw.slice(sIdx);
            return res.status(200).json({ result: safeParseJSON(slice), model });
          }
        }
      } catch (e) { lastErr = e.message; }
    }

    // Automatic Fallback to Sarvam-M if Sarvam Key is provided
    if (sarvamKey && String(sarvamKey).trim()) {
      const sRes = await fetch('https://api.sarvam.ai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-subscription-key': String(sarvamKey).trim()
        },
        body: JSON.stringify({
          model: 'sarvam-105b',
          messages: [
            { role: 'system', content: 'Return strictly valid JSON only. No markdown fences or extra text.' },
            { role: 'user', content: prompt }
          ],
          temperature: temp
        })
      });
      const sData = await sRes.json();
      if (sRes.ok) {
        const raw = sData.choices?.[0]?.message?.content || '';
        const sIdx = raw.indexOf(openCh), eIdx = raw.lastIndexOf(closeCh);
        if (sIdx !== -1 && eIdx !== -1) {
          return res.status(200).json({ result: safeParseJSON(raw.slice(sIdx, eIdx + 1)), model: 'sarvam-105b' });
        }
      } else {
        lastErr += ` | Sarvam: ${sData.error?.message || sRes.status}`;
      }
    }

    return res.status(502).json({ error: lastErr });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
