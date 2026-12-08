try { require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') }); } catch {}
const express = require('express');
const router = express.Router();

const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const URL = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

const SYSTEM = `Kamu adalah asisten aplikasi Anna Brew (Purchase Order Management untuk Anna Brew Coffee & Eatery).
Jawab dalam Bahasa Indonesia, singkat dan jelas.
Jika datanya tidak diberikan, katakan tidak tahu. Jangan mengarang data PO, supplier, atau angka.`;

router.post('/chat', async (req, res) => {
  const message = String(req.body?.message || '').trim();
  if (!message) return res.status(400).json({ error: 'Pesan kosong.' });
  if (!process.env.GEMINI_API_KEY) {
    return res.status(500).json({ error: 'GEMINI_API_KEY belum diisi di backend/.env' });
  }

  // riwayat opsional: [{ role: 'user' | 'model', text: '...' }]
  const history = (Array.isArray(req.body?.history) ? req.body.history.slice(-10) : [])
    .map((h) => ({
      role: h?.role === 'model' ? 'model' : 'user',
      parts: [{ text: String(h?.text || '') }],
    }))
    .filter((h) => h.parts[0].text);
  while (history.length && history[0].role !== 'user') history.shift();
  const contents = [...history, { role: 'user', parts: [{ text: message }] }];

  try {
    const r = await fetch(URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': process.env.GEMINI_API_KEY,
      },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM }] }, contents }),
    });
    const data = await r.json();
    if (!r.ok) {
      console.error('Gemini error:', r.status, data?.error?.message);
      return res.status(502).json({
        error: 'Gemini menolak permintaan',
        status: r.status,
        detail: data?.error?.message,
      });
    }
    const reply =
      (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('') ||
      '(Tidak ada jawaban)';
    console.log('[gemini] Gemini menjawab,', reply.length, 'karakter');
    res.json({ reply });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Gagal menghubungi Gemini.' });
  }
});

module.exports = router;
