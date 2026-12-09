// Endpoint untuk web (frontend-main). Data database relasional diubah ke bentuk yang dipakai tampilan web:
//   GET    /api/data                      -> { pos, suppliers, products, users, discrepancies }
//   POST   /api/data/:collection          -> tambah data, mengembalikan { item }
//   PUT    /api/data/:collection/:id      -> ubah data, mengembalikan { item }
//   DELETE /api/data/:collection/:id      -> hapus data
// :collection = pos | suppliers | products | users | discrepancies
// Query baca ada di ../dal/dataAccess.js, validasi input (Zod) di ../validation/schemas.js.
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const pool = require('../db');
const { requireRole } = require('../middleware/auth');
const { wrap, httpError } = require('../utils/http');
const { defaultUserPassword } = require('../config');
const schemas = require('../validation/schemas');
const {
  MANAGERS, two, toDate, str, WEB_TO_PO, WEB_TO_DISC, DISC_TO_WEB, poWebStatus,
  supplierOut, productOut, userOut,
  loadSuppliers, invalidateSuppliers, loadProducts, loadUsers, loadPos, loadDiscrepancies,
} = require('../dal/dataAccess');

const TAX_RATE = 0.11; // PPN 11% otomatis, sama dengan aplikasi mobile

// GET /api/data
router.get('/', wrap(async (req, res) => {
  const [pos, suppliers, products, users, discrepancies] = await Promise.all([
    loadPos(),
    loadSuppliers(),
    loadProducts(),
    loadUsers(req.user),
    loadDiscrepancies(),
  ]);
  res.json({ status: 'success', pos, suppliers, products, users, discrepancies });
}));

router.put('/users/:id/password', requireRole(...MANAGERS), wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) throw httpError(404, 'User tidak ditemukan.');
  const { password } = schemas.parse(schemas.passwordSchema, req.body);
  const [rows] = await pool.query('SELECT id FROM users WHERE id=?', [id]);
  if (!rows.length) throw httpError(404, 'User tidak ditemukan.');
  const hash = await bcrypt.hash(password, 10);
  await pool.query('UPDATE users SET password_hash=?, otp_code=NULL, otp_expires_at=NULL WHERE id=?', [hash, id]);
  res.json({ status: 'success', message: 'Password user berhasil diubah.' });
}));

// ---------------------------------------------------------------- supplier
const duplicate = (e, message) => {
  if (e && e.code === 'ER_DUP_ENTRY') throw httpError(409, message);
  throw e;
};

function readSupplier(body) {
  const b = schemas.parse(schemas.supplierSchema, body);
  return {
    name: b.nama,
    code: b.kode,
    email: b.email,
    phone: b.tel,
    city: b.kota,
    address: b.alamat,
    status: b.st,
  };
}

const suppliers = {
  async create(b) {
    const s = readSupplier(b);
    try {
      const code = s.code || (await nextSupplierCode());
      invalidateSuppliers();
      const [r] = await pool.query(
        'INSERT INTO suppliers (name,email,phone,address,code,city,status) VALUES (?,?,?,?,?,?,?)',
        [s.name, s.email, s.phone, s.address, code, s.city, s.status]
      );
      invalidateSuppliers();
      return supplierOut((await pool.query('SELECT * FROM suppliers WHERE id=?', [r.insertId]))[0][0]);
    } catch (e) {
      return duplicate(e, 'Kode supplier sudah dipakai.');
    }
  },
  async update(id, b) {
    const s = readSupplier(b);
    const [r] = await pool.query(
      'UPDATE suppliers SET name=?, email=?, phone=?, address=?, code=?, city=?, status=? WHERE id=?',
      [s.name, s.email, s.phone, s.address, s.code || null, s.city, s.status, id]
    );
    invalidateSuppliers();
    if (!r.affectedRows) throw httpError(404, 'Supplier tidak ditemukan.');
    return supplierOut((await pool.query('SELECT * FROM suppliers WHERE id=?', [id]))[0][0]);
  },
  async remove(id) {
    const [[used]] = await pool.query(
      'SELECT (SELECT COUNT(*) FROM products WHERE supplier_id=?) + (SELECT COUNT(*) FROM purchase_orders WHERE supplier_id=?) AS c',
      [id, id]
    );
    if (used.c > 0) throw httpError(409, 'Supplier tidak dapat dihapus karena masih dipakai oleh produk atau PO. Ubah statusnya menjadi Nonaktif.');
    const [r] = await pool.query('DELETE FROM suppliers WHERE id=?', [id]);
    invalidateSuppliers();
    if (!r.affectedRows) throw httpError(404, 'Supplier tidak ditemukan.');
  },
};

async function nextSupplierCode() {
  const [[r]] = await pool.query(
    "SELECT IFNULL(MAX(CAST(SUBSTRING(code, 5) AS UNSIGNED)), 0) + 1 AS n FROM suppliers WHERE code LIKE 'SUP-%'"
  );
  return 'SUP-' + String(r.n).padStart(3, '0');
}

// ---------------------------------------------------------------- produk
async function readProduct(body) {
  const b = schemas.parse(schemas.productSchema, body);
  const [sup] = await pool.query('SELECT id FROM suppliers WHERE name=?', [b.supplier]);
  if (!sup.length) throw httpError(422, 'Supplier tidak ditemukan.');
  return { supplier_id: sup[0].id, name: b.nama, sku: b.sku, category: b.kategori || 'Green Bean', price: b.harga, stock: b.stok };
}

const productById = async (id) =>
  productOut((await pool.query('SELECT p.*, s.name AS supplier_name FROM products p JOIN suppliers s ON s.id=p.supplier_id WHERE p.id=?', [id]))[0][0]);

const products = {
  async create(b) {
    const p = await readProduct(b);
    try {
      const [r] = await pool.query(
        'INSERT INTO products (supplier_id,name,sku,unit,price,category,stock) VALUES (?,?,?,?,?,?,?)',
        [p.supplier_id, p.name, p.sku, 'kg', p.price, p.category, p.stock]
      );
      return await productById(r.insertId);
    } catch (e) {
      return duplicate(e, 'SKU sudah dipakai produk lain.');
    }
  },
  async update(id, b) {
    const p = await readProduct(b);
    try {
      const [r] = await pool.query(
        'UPDATE products SET supplier_id=?, name=?, sku=?, price=?, category=?, stock=? WHERE id=?',
        [p.supplier_id, p.name, p.sku, p.price, p.category, p.stock, id]
      );
      if (!r.affectedRows) throw httpError(404, 'Produk tidak ditemukan.');
      return await productById(id);
    } catch (e) {
      return duplicate(e, 'SKU sudah dipakai produk lain.');
    }
  },
  async remove(id) {
    const [[used]] = await pool.query('SELECT COUNT(*) AS c FROM purchase_order_items WHERE product_id=?', [id]);
    if (used.c > 0) throw httpError(409, 'Produk tidak dapat dihapus karena sudah dipakai pada PO.');
    const [r] = await pool.query('DELETE FROM products WHERE id=?', [id]);
    if (!r.affectedRows) throw httpError(404, 'Produk tidak ditemukan.');
  },
};

// ---------------------------------------------------------------- user
function readUser(body) {
  const b = schemas.parse(schemas.userSchema, body);
  return { name: b.nama, email: b.email, location: b.lokasi, role: b.role, status: b.st };
}

const userById = async (id) =>
  userOut((await pool.query('SELECT id, name, email, location, role, status, created_at FROM users WHERE id=?', [id]))[0][0]);

const users = {
  async create(b) {
    const u = readUser(b);
    const hash = await bcrypt.hash(defaultUserPassword, 10);
    try {
      const [r] = await pool.query(
        'INSERT INTO users (name,email,password_hash,role,location,status) VALUES (?,?,?,?,?,?)',
        [u.name, u.email, hash, u.role, u.location, u.status]
      );
      return await userById(r.insertId);
    } catch (e) {
      return duplicate(e, 'Email sudah terdaftar.');
    }
  },
  async update(id, b, req) {
    const u = readUser(b);
    if (Number(id) === req.user.id && u.status === 'Nonaktif') throw httpError(409, 'Anda tidak dapat menonaktifkan akun sendiri.');
    if (Number(id) === req.user.id && !MANAGERS.includes(u.role)) throw httpError(409, 'Anda tidak dapat menurunkan peran akun sendiri.');
    try {
      const [r] = await pool.query('UPDATE users SET name=?, email=?, location=?, role=?, status=? WHERE id=?', [
        u.name, u.email, u.location, u.role, u.status, id,
      ]);
      if (!r.affectedRows) throw httpError(404, 'User tidak ditemukan.');
      return await userById(id);
    } catch (e) {
      return duplicate(e, 'Email sudah terdaftar.');
    }
  },
  async remove(id, req) {
    if (Number(id) === req.user.id) throw httpError(409, 'Anda tidak dapat menghapus akun sendiri.');
    const [r] = await pool.query('DELETE FROM users WHERE id=?', [id]);
    if (!r.affectedRows) throw httpError(404, 'User tidak ditemukan.');
  },
};

// ---------------------------------------------------------------- purchase order
const nextSeq = async (conn, table, col) => {
  const [[r]] = await conn.query(
    `SELECT IFNULL(MAX(CAST(SUBSTRING_INDEX(${col}, '-', -1) AS UNSIGNED)), 0) + 1 AS next FROM ${table} FOR UPDATE`
  );
  return r.next;
};

const pos = {
  // body: { sup, dueDate, items: [{ s: sku, q: jumlah }] }
  async create(body, req) {
    const b = schemas.parse(schemas.poCreateSchema, body);
    const supName = b.sup;
    const qty = new Map();
    for (const it of b.items) qty.set(it.s, (qty.get(it.s) || 0) + it.q);
    const due = toDate(b.dueDate);

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [sups] = await conn.query('SELECT id, status FROM suppliers WHERE name=?', [supName]);
      if (!sups.length) throw httpError(422, 'Supplier tidak ditemukan.');
      if (sups[0].status === 'Nonaktif') throw httpError(422, 'Supplier sedang nonaktif.');
      const [prods] = await conn.query('SELECT id, sku, price FROM products WHERE supplier_id=? AND sku IN (?)', [sups[0].id, [...qty.keys()]]);
      if (prods.length !== qty.size) throw httpError(422, 'Ada produk yang bukan milik supplier terpilih.');

      let subtotal = 0;
      for (const p of prods) subtotal += p.price * qty.get(p.sku);
      const tax = Math.round(subtotal * TAX_RATE);

      const now = new Date();
      const seq = await nextSeq(conn, 'purchase_orders', 'po_number');
      const poNumber = `PO-${now.getFullYear()}-${two(now.getMonth() + 1)}-${String(seq).padStart(4, '0')}`;
      const expected = due || new Date(now.getTime() + 7 * 86400000);

      const [r] = await conn.query(
        `INSERT INTO purchase_orders (po_number, supplier_id, created_by, status, subtotal, tax, total, ordered_at, expected_at)
         VALUES (?, ?, ?, 'pending', ?, ?, ?, NOW(), ?)`,
        [poNumber, sups[0].id, req.user.id, subtotal, tax, subtotal + tax, expected]
      );
      for (const p of prods) {
        const q = qty.get(p.sku);
        await conn.query(
          'INSERT INTO purchase_order_items (po_id, product_id, quantity, unit_price, subtotal) VALUES (?, ?, ?, ?, ?)',
          [r.insertId, p.id, q, p.price, p.price * q]
        );
      }
      await conn.query('INSERT INTO purchase_order_logs (po_id, user_id, action, note) VALUES (?, ?, ?, ?)', [
        r.insertId, req.user.id, 'created', 'PO Dibuat — Menunggu Konfirmasi',
      ]);
      await conn.commit();
      return (await loadPos(poNumber))[0];
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  },

  // body: { st, logs: [{ t }] } -> st = status tampilan web, logs = catatan aktivitas BARU saja
  async update(number, body, req) {
    const b = schemas.parse(schemas.poUpdateSchema, body);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [rows] = await conn.query('SELECT * FROM purchase_orders WHERE po_number=? FOR UPDATE', [number]);
      if (!rows.length) throw httpError(404, 'PO tidak ditemukan.');
      const po = rows[0];

      const wanted = WEB_TO_PO[b.st];
      if (b.st && wanted && b.st !== poWebStatus(po)) {
        if (!['pending', 'approved', 'shipping'].includes(po.status)) throw httpError(409, 'Status PO ini tidak dapat diubah.');
        await conn.query('UPDATE purchase_orders SET status=? WHERE id=?', [wanted, po.id]);
      }

      const logs = Array.isArray(b.logs) ? b.logs.slice(0, 10) : [];
      for (const l of logs) {
        const text = str(l && l.t, 255);
        if (!text) continue;
        const action = /disetujui/i.test(text) ? 'approved' : /ditolak/i.test(text) ? 'rejected' : 'note';
        await conn.query('INSERT INTO purchase_order_logs (po_id, user_id, action, note) VALUES (?, ?, ?, ?)', [po.id, req.user.id, action, text]);
      }
      await conn.commit();
      return (await loadPos(number))[0];
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  },
};

// ---------------------------------------------------------------- discrepancy
const discrepancies = {
  async update(number, body) {
    const b = schemas.parse(schemas.discrepancyUpdateSchema, body);
    const status = WEB_TO_DISC[b.st];
    const [[cur]] = await pool.query('SELECT status FROM discrepancies WHERE disc_number=?', [number]);
    if (!cur) throw httpError(404, 'Laporan tidak ditemukan.');
    // "Menunggu Review" mencakup submitted dan reviewed: jangan ubah bila sudah salah satunya
    if (DISC_TO_WEB[cur.status] !== b.st) {
      await pool.query('UPDATE discrepancies SET status=? WHERE disc_number=?', [status, number]);
    }
    return (await loadDiscrepancies(number))[0];
  },
};

// ---------------------------------------------------------------- routing
// Aturan: semua akun boleh membaca dan membuat PO; mengubah master data/user/PO/discrepancy khusus Manager & Admin.
const HANDLERS = {
  suppliers: { handler: suppliers, id: Number, guard: { create: MANAGERS, update: MANAGERS, remove: MANAGERS } },
  products: { handler: products, id: Number, guard: { create: MANAGERS, update: MANAGERS, remove: MANAGERS } },
  users: { handler: users, id: Number, guard: { create: MANAGERS, update: MANAGERS, remove: MANAGERS } },
  pos: { handler: pos, id: String, guard: { create: null, update: MANAGERS } },
  discrepancies: { handler: discrepancies, id: String, guard: { update: MANAGERS } },
};

function route(method, action) {
  return (req, res, next) => {
    const cfg = HANDLERS[req.params.collection];
    const fn = cfg && cfg.handler[action];
    if (!fn) return next(httpError(cfg ? 405 : 404, cfg ? 'Aksi ini tidak tersedia untuk data tersebut.' : 'Data tidak ditemukan.'));
    const roles = cfg.guard[action];
    const run = () =>
      Promise.resolve()
        .then(async () => {
          const id = req.params.id == null ? undefined : cfg.id(req.params.id);
          if (action === 'remove') {
            await fn(id, req);
            return res.json({ status: 'success' });
          }
          const item = action === 'create' ? await fn(req.body || {}, req) : await fn(id, req.body || {}, req);
          res.status(action === 'create' ? 201 : 200).json({ status: 'success', item });
        })
        .catch(next);
    if (roles) return requireRole(...roles)(req, res, run);
    return run();
  };
}

router.post('/:collection', route('post', 'create'));
router.put('/:collection/:id', route('put', 'update'));
router.delete('/:collection/:id', route('delete', 'remove'));

module.exports = router;
