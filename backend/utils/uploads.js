const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
const MAX_BYTES = 3 * 1024 * 1024;
const TYPES = { 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

const invalidImage = (message) => Object.assign(new Error(message), { status: 422 });

function matchesSignature(buffer, mimeType) {
  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  return mimeType === 'image/webp' &&
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP';
}

function parseImage(dataUrl) {
  if (dataUrl == null) return null;
  if (typeof dataUrl !== 'string') {
    throw invalidImage('Data foto tidak valid.');
  }
  const m = /^data:(image\/[a-z+.-]+);base64,([A-Za-z0-9+/=\r\n]+)$/i.exec(dataUrl);
  if (!m || !TYPES[m[1].toLowerCase()]) {
    throw invalidImage('Format foto tidak didukung. Gunakan JPG, PNG, atau WEBP.');
  }
  const encoded = m[2].replace(/[\r\n]/g, '');
  if (
    !encoded ||
    encoded.length > Math.ceil(MAX_BYTES / 3) * 4 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)
  ) {
    throw invalidImage(encoded ? 'Data foto tidak valid.' : 'Foto tidak boleh kosong.');
  }
  const buf = Buffer.from(encoded, 'base64');
  if (
    !buf.length ||
    buf.length > MAX_BYTES ||
    buf.toString('base64').replace(/=+$/, '') !== encoded.replace(/=+$/, '')
  ) {
    throw invalidImage('Ukuran foto maksimal 3 MB atau data foto tidak valid.');
  }
  const mimeType = m[1].toLowerCase();
  if (!matchesSignature(buf, mimeType)) {
    throw invalidImage('Isi foto tidak sesuai dengan format yang dinyatakan.');
  }
  return { buffer: buf, mimeType };
}

const imageName = (mimeType) =>
  `disc-${Date.now()}-${crypto.randomBytes(12).toString('hex')}.${TYPES[mimeType]}`;
const exists = (name) => !!name && /^[\w.-]+$/.test(name) && fs.existsSync(path.join(UPLOAD_DIR, name));

module.exports = { parseImage, imageName, exists, UPLOAD_DIR };
