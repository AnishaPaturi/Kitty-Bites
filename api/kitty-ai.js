// Vercel Serverless Function fallback (/api/kitty-ai)
// Mirrors Supabase Edge Function behavior when deployed on Vercel with server-side GEMINI_API_KEY.

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  const authHeader = req.headers.authorization;

  if (supabaseUrl && supabaseAnonKey) {
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    const authRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { Authorization: authHeader, apikey: supabaseAnonKey }
    });
    if (!authRes.ok) {
      return res.status(401).json({ error: 'Invalid session' });
    }
  }

  const geminiKey = process.env.GEMINI_API_KEY;
  if (!geminiKey) {
    return res.status(503).json({ error: 'AI API key not configured', fallbackRequired: true });
  }

  const { mode, payload = {} } = req.body || {};
  if (!['chat', 'parse_food', 'analyze_photo', 'detect_food_photos', 'transcribe_audio'].includes(mode)) {
    return res.status(400).json({ error: 'Invalid mode' });
  }

  try {
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const parts = [
      {
        text: `You are Kitty, a supportive nutrition assistant. Return valid JSON only for mode=${mode}. Never shame desserts or prescribe fasting. Respect allergies strictly.`
      }
    ];
    if (payload.imageBase64) {
      parts.push({ inlineData: { mimeType: payload.mimeType || 'image/jpeg', data: payload.imageBase64 } });
    } else if (payload.audioBase64) {
      parts.push({ inlineData: { mimeType: payload.mimeType || 'audio/webm', data: payload.audioBase64 } });
    } else {
      parts.push({ text: JSON.stringify(payload).slice(0, 8000) });
    }

    const upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.3, maxOutputTokens: 1200 }
        })
      }
    );

    if (!upstream.ok) {
      const txt = await upstream.text();
      return res.status(502).json({ error: txt.slice(0, 200), fallbackRequired: true });
    }
    const json = await upstream.json();
    const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const parsed = JSON.parse(raw.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim());
    return res.status(200).json({ provider: 'cloud_gemini', isEstimate: true, result: parsed });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'AI error', fallbackRequired: true });
  }
}
