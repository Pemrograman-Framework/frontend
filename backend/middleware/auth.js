const jwt = require('jsonwebtoken');
const { jwtSecret } = require('../config');
const users = require('../prisma/users');

const KNOWN_APP_ROLES = new Set(['Admin', 'Manager', 'Staff', 'Staff Gudang']);

const SECRET = jwtSecret;
const COOKIE = 'ab_session';

/**
 * @param {import('express').Response} res
 */
const unauthorized = (res) =>
  res.status(401).json({ status: 'error', message: 'Sesi berakhir. Silakan login kembali.' });

// Token boleh datang dari header Authorization (aplikasi Flutter) atau cookie httpOnly (web)
/**
 * @param {Pick<import('express').Request, 'headers'>} req
 */
function readToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7);
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const p = part.trim();
    if (p.startsWith(COOKIE + '=')) return decodeURIComponent(p.slice(COOKIE.length + 1));
  }
  return null;
}

/**
 * Database roles remain strings for compatibility with existing user rows.
 * Unknown legacy values are branded as non-authorizing roles at the type level.
 * @param {string} role
 * @returns {import('../src/contracts/auth.js').AppRole}
 */
function toAppRole(role) {
  if (KNOWN_APP_ROLES.has(role)) {
    return /** @type {import('../src/contracts/auth.js').KnownRole} */ (role);
  }
  return /** @type {import('../src/contracts/auth.js').LegacyRole} */ (role);
}

/**
 * @param {import('../src/contracts/auth.js').AppRole | undefined} role
 * @returns {role is import('../src/contracts/auth.js').KnownRole}
 */
function isKnownAppRole(role) {
  return typeof role === 'string' && KNOWN_APP_ROLES.has(role);
}

/** @type {import('express').RequestHandler} */
async function auth(req, res, next) {
  const token = readToken(req);
  if (!token) return unauthorized(res);
  /** @type {number | undefined} */
  let userId;
  try {
    const payload = jwt.verify(token, SECRET);
    if (typeof payload === 'string' || payload.purpose) return unauthorized(res);
    userId = Number(payload.id);
    if (!Number.isSafeInteger(userId) || userId < 1) return unauthorized(res);
  } catch {
    return unauthorized(res);
  }
  try {
    // Ambil data terbaru: akun yang dihapus / dinonaktifkan langsung kehilangan akses
    if (userId === undefined) return unauthorized(res);
    const u = await users.findById(userId);
    if (!u || (u.status && u.status !== 'Aktif')) return unauthorized(res);
    /** @type {import('../src/contracts/auth.js').AuthenticatedIdentity} */
    req.user = { id: u.id, name: u.name, role: toAppRole(u.role) };
    next();
  } catch (e) {
    next(e);
  }
}

// Pembatasan peran untuk aksi kelola data (web)
/**
 * @param {...import('../src/contracts/auth.js').KnownRole} roles
 * @returns {import('express').RequestHandler}
 */
const requireRole = (...roles) => (req, res, next) => {
  const role = req.user && req.user.role;
  if (!isKnownAppRole(role) || !roles.includes(role)) {
    return res.status(403).json({
      status: 'error',
      message: 'Akun Anda tidak memiliki izin untuk mengubah data ini. Gunakan akun Manager atau Admin.',
    });
  }
  next();
};

module.exports = auth;
module.exports.SECRET = SECRET;
module.exports.COOKIE = COOKIE;
module.exports.requireRole = requireRole;
module.exports.toAppRole = toAppRole;
