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

  const { keys = [], sarvamKey = '', prompt = '', temp = 0.7, expectObj = false } = req.body || {};
  if (!keys.length && !sarvamKey) {
    return res.status(400).json({ error: 'Please provide at least one Gemini API Key or Sarvam AI Key.' });
  }

  const openCh = expectObj ? '{' : '[';
  const closeCh = expectObj ? '}' : ']';
  let lastErr = 'All keys exhausted';

  try {
    const fastModels = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];
    for (const key of keys) {
      for (const model of fastModels) {
        try {
          const genRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: {
                responseMimeType: 'application/json',
                temperature: temp,
                maxOutputTokens: 8192,
                thinkingConfig: { thinkingBudget: 0 }
              }
            })
          });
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

    // Fallback to Sarvam-M if Gemini keys fail
    if (sarvamKey) {
      const sRes = await fetch('https://api.sarvam.ai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-subscription-key': sarvamKey
        },
        body: JSON.stringify({
          model: 'sarvam-m',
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
          return res.status(200).json({ result: safeParseJSON(slice), model: 'sarvam-m' });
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
