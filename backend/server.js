const { port, clientOrigins } = require('./config');
const express = require('express');
const cors = require('cors');
const path = require('path');
const { randomBytes } = require('crypto');
const auth = require('./middleware/auth');
const pool = require('./db');
const { UPLOAD_DIR } = require('./utils/uploads');
const { standardizeResponse } = require('./utils/response');

const app = express();
// Web (Next.js) memakai cookie, jadi CORS harus menyebut origin secara eksplisit.
// Origin dari localhost / jaringan lokal diizinkan; aplikasi mobile tidak mengirim Origin sama sekali.
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/;
app.use(cors({
  origin: (origin, cb) => cb(null, !origin || clientOrigins.includes(origin) || LOCAL.test(origin)),
  credentials: true,
}));
app.use((req, res, next) => {
  req.requestId = randomBytes(8).toString('hex');
  res.set('X-Request-Id', req.requestId);
  next();
});
app.use(express.json({ limit: '12mb' }));
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.use('/api', standardizeResponse);
app.get('/uploads/:name', async (req, res, next) => {
  const name = String(req.params.name || '');
  if (!/^[\w.-]+$/.test(name)) return res.status(404).end();
  try {
    const [rows] = await pool.query(
      'SELECT photo_data, photo_mime_type FROM discrepancies WHERE photo_name=? LIMIT 1',
      [name]
    );
    if (rows.length && rows[0].photo_data) {
      res.set('Cache-Control', 'private, max-age=3600');
      return res.type(rows[0].photo_mime_type).send(rows[0].photo_data);
    }
    return res.sendFile(path.join(UPLOAD_DIR, name), (err) => {
      if (err) next(err);
    });
  } catch (e) {
    next(e);
  }
});
app.use('/uploads', express.static(UPLOAD_DIR));

// API pertama (cek server hidup)
app.get('/', (req, res) => {
  res.json({ status: 'success', message: 'Backend Anna Brew Berjalan' });
});

// Publik: login, lupa password
app.use('/api/auth', require('./routes/auth'));

// Semua route di bawah ini wajib membawa token JWT
app.use('/api', auth);
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api', require('./routes/catalog')); // /products, /suppliers, /search
app.use('/api/purchase-orders', require('./routes/purchaseOrders'));
app.use('/api/discrepancies', require('./routes/discrepancies'));
app.use('/api/assistant', require('./routes/assistant'));
app.use('/api/gemini', require('./routes/gemini'));
app.use('/api/data', require('./routes/data')); // data untuk web

app.use((req, res) => {
  res.status(404).json({ status: 'error', message: 'Endpoint tidak ditemukan.' });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) {
    console.error(`[${req.requestId}] ${req.method} ${req.path}`, err);
  }
  res.status(status).json({
    status: 'error',
    message: status === 502 ? err.message : status >= 500 ? 'Terjadi kesalahan pada server.' : err.message,
    ...(status >= 500 ? { request_id: req.requestId } : {}),
    ...(err.errors ? { errors: err.errors } : {}),
  });
});

const { bootstrap } = require('./database/bootstrap');
const isVercel = process.env.VERCEL === '1';
const bootstrapPromise = isVercel ? Promise.resolve({ ok: true }) : bootstrap();

async function handler(req, res) {
  const result = await bootstrapPromise;
  if (!result.ok) {
    console.error('Tabel di database belum cocok dengan yang dibutuhkan backend:\n' + result.problems.join('\n'));
    return res.status(500).json({ status: 'error', message: 'Skema database belum sesuai.' });
  }
  return app(req, res);
}

module.exports = handler;

// Siapkan database sebelum menerima request lokal.
if (require.main === module && !isVercel) {
  bootstrapPromise
  .then((r) => {
    if (!r.ok) {
      console.error('Tabel di database belum cocok dengan yang dibutuhkan backend:\n' + r.problems.join('\n'));
      console.error('Jalankan: npm run setup  (atau ganti DB_NAME di backend/.env dengan nama database baru).');
      process.exit(1);
    }
    app.listen(port, '0.0.0.0', () => console.log(`Server berjalan di http://localhost:${port}`));
  })
  .catch((e) => {
    console.error('Gagal menyiapkan database:', e.message);
    console.error('Pastikan MySQL di XAMPP sudah Start dan isi backend/.env sudah benar.');
    process.exit(1);
  });
}
