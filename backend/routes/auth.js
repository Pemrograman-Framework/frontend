const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { randomInt } = require('crypto');
const users = require('../prisma/users');
const authMw = require('../middleware/auth');
const { SECRET, COOKIE } = authMw;
const { isProd } = require('../config');
const { wrap, httpError } = require('../utils/http');
const { sendPasswordResetCode } = require('../utils/mailer');
const schemas = require('../validation/schemas');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const publicUser = (u) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  location: u.location,
  nama: u.name, // alias untuk tampilan web
});

// POST /api/auth/login
router.post('/login', wrap(async (req, res) => {
  const parsed = schemas.loginSchema.safeParse(req.body && typeof req.body === 'object' ? req.body : {});
  if (!parsed.success) {
    const errors = {};
    for (const issue of parsed.error.issues) errors[issue.path.join('.')] = errors[issue.path.join('.')] || issue.message;
    return res.status(422).json({ status: 'error', message: 'Mohon perbaiki data yang ditandai merah.', errors });
  }
  const { email, password } = parsed.data;

  const user = await users.findByEmail(String(email).trim().toLowerCase());
  const ok = user && (await bcrypt.compare(String(password), user.passwordHash));
  if (!ok) {
    return res.status(401).json({ status: 'error', message: 'Email atau kata sandi salah.' });
  }
  if (user.status && user.status !== 'Aktif') {
    return res.status(403).json({ status: 'error', message: 'Akun Anda dinonaktifkan. Hubungi Admin.' });
  }
  const token = jwt.sign({ id: user.id, role: user.role }, SECRET, { expiresIn: '7d' });
  // Cookie httpOnly dipakai oleh web; aplikasi mobile memakai token di body
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: isProd ? 'none' : 'lax',
    secure: isProd,
    maxAge: 7 * 86400000,
    path: '/',
  });
  res.json({ status: 'success', token, user: publicUser(user) });
}));

// POST /api/auth/forgot -> kirim kode OTP 4 digit melalui email
router.post('/forgot', wrap(async (req, res) => {
  const email = String((req.body || {}).email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) {
    throw httpError(422, 'Email tidak valid. Contoh: aliyah@gmail.com.');
  }
  const user = await users.findPasswordResetTarget(email);
  const body = { status: 'success', message: 'Jika email terdaftar, kode OTP telah dikirim.' };
  if (user) {
    const otp = String(randomInt(1000, 10000));
    await users.saveOtp(user.id, otp);
    try {
      await sendPasswordResetCode(email, otp);
    } catch (error) {
      console.error('Gagal mengirim email OTP reset password:', error);
      try {
        await users.clearOtpIfMatch(user.id, otp);
      } catch (cleanupError) {
        console.error('Gagal membatalkan OTP reset password setelah email gagal:', cleanupError);
      }
      throw httpError(502, 'Email OTP gagal dikirim. Periksa konfigurasi email lalu coba lagi.');
    }
  }
  res.json(body);
}));

// POST /api/auth/verify-otp
router.post('/verify-otp', wrap(async (req, res) => {
  const email = String((req.body || {}).email || '').trim().toLowerCase();
  const otp = String((req.body || {}).otp || '').trim();
  const user = await users.findByValidOtp(email, otp);
  if (!user || !/^\d{4}$/.test(otp)) {
    throw httpError(400, 'Kode OTP salah atau sudah kedaluwarsa.');
  }
  const resetToken = jwt.sign({ id: user.id, purpose: 'reset' }, SECRET, { expiresIn: '10m' });
  res.json({ status: 'success', resetToken });
}));

// POST /api/auth/reset-password
router.post('/reset-password', wrap(async (req, res) => {
  const { resetToken, password } = req.body || {};
  let payload;
  try {
    payload = jwt.verify(String(resetToken || ''), SECRET);
  } catch {
    throw httpError(400, 'Sesi atur ulang password sudah habis. Ulangi dari awal.');
  }
  if (payload.purpose !== 'reset') throw httpError(400, 'Token tidak valid.');
  const userId = Number(payload.id);
  if (!Number.isSafeInteger(userId) || userId < 1) throw httpError(400, 'Token tidak valid.');
  if (!password || String(password).length < 8) throw httpError(422, 'Gunakan minimal 8 karakter.');

  const hash = await bcrypt.hash(String(password), 10);
  await users.resetPassword(userId, hash);
  res.json({ status: 'success', message: 'Password berhasil diubah.' });
}));

// POST /api/auth/logout
router.post('/logout', (req, res) => {
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ status: 'success' });
});

// GET /api/auth/me
router.get('/me', authMw, wrap(async (req, res) => {
  const user = await users.findById(req.user.id);
  if (!user) throw httpError(401, 'Sesi berakhir. Silakan login kembali.');
  res.json({ status: 'success', user: publicUser(user) });
}));

module.exports = router;
