const nodemailer = require('nodemailer');
const { smtp } = require('../config');

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}[char]));

async function sendPasswordResetCode(email, otp) {
  if (!smtp.host || !smtp.user || !smtp.password || !smtp.from) {
    throw new Error('Konfigurasi SMTP belum lengkap.');
  }
  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: { user: smtp.user, pass: smtp.password },
  });
  await transporter.sendMail({
    from: smtp.from,
    to: email,
    subject: 'Kode OTP reset password Anna Brew',
    text: `Kode OTP reset password Anda: ${otp}. Kode berlaku selama 10 menit.`,
    html: `<p>Kode OTP reset password Anna Brew Anda:</p><p style="font-size:24px;font-weight:bold;letter-spacing:6px">${escapeHtml(otp)}</p><p>Kode berlaku selama 10 menit. Jika Anda tidak meminta reset password, abaikan email ini.</p>`,
  });
}

module.exports = { sendPasswordResetCode };
