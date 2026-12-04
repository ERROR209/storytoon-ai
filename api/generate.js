function safeParseJSON(raw) {
  let clean = (raw || '').replace(/```json/gi, '').replace(/```/g, '').trim();
  try {
    return JSON.parse(clean);
  } catch (e) {
    let repaired = '';
    let inStr = false, esc = false;
    const stack = [];
    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      repaired += ch;
      if (esc) { esc = false; continue; }
      if (ch === '\\') { esc = true; continue; }
      if (ch === '"') { inStr = !inStr; continue; }
      if (!inStr) {
        if (ch === '{' || ch === '[') stack.push(ch);
        else if (ch === '}' && stack[stack.length - 1] === '{') stack.pop();
        else if (ch === ']' && stack[stack.length - 1] === '[') stack.pop();
      }
    }
    if (inStr) repaired += '"';
    repaired = repaired.replace(/,\s*([}\]])?$/, '');
    while (stack.length > 0) {
      const open = stack.pop();
      repaired += (open === '{') ? '}' : ']';
    }
    return JSON.parse(repaired);
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const body = req.body || {};
  const action = body.action || 'text';
  const rawKeys = Array.isArray(body.keys)
    ? body.keys
    : String(body.geminiKey || '').split(',').map(k => k.trim()).filter(Boolean);

  // 1. Handle Gemini Multi-Speaker TTS Audio Requests
  if (action === 'tts') {
    const key = rawKeys[0];
    if (!key) return res.status(400).json({ error: 'Missing Gemini API key for TTS' });
    try {
      const ttsRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body.payload || {})
        }
      );
      const ttsData = await ttsRes.json();
      if (!ttsRes.ok) {
        return res.status(ttsRes.status).json({ error: ttsData.error?.message || `TTS HTTP ${ttsRes.status}` });
      }
      const audioBase64 = ttsData.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || '';
      return res.status(200).json({ audioBase64 });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  // 2. Handle Script / Story Architect JSON Generation
  const { sarvamKey = '', prompt = '', temp = 0.7, expectObject = false, expectObj = false } = body;
  const isObj = Boolean(expectObject || expectObj);
  if (!rawKeys.length && !sarvamKey) {
    return res.status(400).json({ error: 'Please provide at least one Gemini API Key or Sarvam AI Key.' });
  }

  const openCh = isObj ? '{' : '[';
  const closeCh = isObj ? '}' : ']';
  let lastErr = 'All keys exhausted';

  try {
    const fastModels = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-2.5-flash'];
    for (const key of rawKeys) {
      for (const model of fastModels) {
        try {
          const genRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: {
                  responseMimeType: 'application/json',
                  temperature: temp,
                  maxOutputTokens: 8192,
                  ...(model.includes('2.5') ? { thinkingConfig: { thinkingBudget: 0 } } : {})
                }
              })
            }
          );
          const genData = await genRes.json();
          if (!genRes.ok) {
            lastErr = genData.error?.message || `HTTP ${genRes.status}`;
            continue;
          }
          const raw = genData.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const sIdx = raw.indexOf(openCh);
          const eIdx = raw.lastIndexOf(closeCh);
          if (sIdx !== -1) {
            const slice = (eIdx > sIdx) ? raw.slice(sIdx, eIdx + 1) : raw.slice(sIdx);
            return res.status(200).json({ result: safeParseJSON(slice), model });
          }
        } catch (e) {
          lastErr = e.message;
        }
      }
    }

    // Fallback to Sarvam-105B (replaces deprecated sarvam-m)
    if (sarvamKey) {
      const sRes = await fetch('https://api.sarvam.ai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-subscription-key': sarvamKey
        },
        body: JSON.stringify({
          model: 'sarvam-105b',
          temperature: temp,
          messages: [
            { role: 'system', content: 'Return ONLY valid raw JSON. No markdown fences.' },
            { role: 'user', content: prompt }
          ]
        })
      });
      const sData = await sRes.json();
      if (sRes.ok) {
        const raw = sData.choices?.[0]?.message?.content || '';
        const sIdx = raw.indexOf(openCh);
        const eIdx = raw.lastIndexOf(closeCh);
        if (sIdx !== -1) {
          const slice = (eIdx > sIdx) ? raw.slice(sIdx, eIdx + 1) : raw.slice(sIdx);
          return res.status(200).json({ result: safeParseJSON(slice), model: 'sarvam-105b' });
        }
      } else {
        lastErr = sData.error?.message || lastErr;
      }
    }

    return res.status(502).json({ error: lastErr });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
