// Memuat file .env milik folder backend, di mana pun perintah dijalankan
// (dari folder backend maupun dari root project web).
require('dotenv').config({ path: require('path').join(__dirname, '.env') });

const isProd = process.env.NODE_ENV === 'production';
const jwtSecret = process.env.JWT_SECRET || (isProd ? '' : 'dev-secret-change-me');
const defaultUserPassword =
  process.env.DEFAULT_USER_PASSWORD || (isProd ? '' : 'Anna2026!');

if (isProd && jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be set to at least 32 characters in production.');
}
if (isProd && defaultUserPassword.length < 12) {
  throw new Error('DEFAULT_USER_PASSWORD must be set to at least 12 characters in production.');
}

module.exports = {
  port: Number(process.env.PORT || 4000),
  isProd,
  jwtSecret,
  // Password awal untuk akun yang dibuat dari halaman Kelola User (web)
  defaultUserPassword,
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    password: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || '',
  },
  clientOrigins: (process.env.CLIENT_ORIGIN || 'http://localhost:3000,http://127.0.0.1:3000')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
};
