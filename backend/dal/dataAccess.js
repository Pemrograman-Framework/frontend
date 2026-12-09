// Data Access Layer: seluruh query baca untuk endpoint web ada di sini.
// Pembacaan data user difilter berdasarkan hak akses pemanggil (role / user_id).
const pool = require('../db');
const uploads = require('../utils/uploads');

const MANAGERS = ['Admin', 'Manager'];
const SUPPLIER_CACHE_TTL_MS = 60 * 1000; // cache daftar supplier 60 detik

// ---------------------------------------------------------------- format
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const two = (n) => String(n).padStart(2, '0');
const toDate = (v) => {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};
const fmtDate = (v) => {
  const d = toDate(v);
  return d ? `${two(d.getDate())} ${BULAN[d.getMonth()]} ${d.getFullYear()}` : '-';
};
const fmtDateTime = (v) => {
  const d = toDate(v);
  return d ? `${fmtDate(d)}, ${two(d.getHours())}:${two(d.getMinutes())}` : '-';
};
const isoDate = (v) => {
  const d = toDate(v);
  return d ? `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` : '';
};
const str = (v, max = 255) => String(v == null ? '' : v).trim().slice(0, max);
const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
};

// ---------------------------------------------------------------- status
const PO_TO_WEB = {
  pending: 'Menunggu Konfirmasi',
  approved: 'Sedang Dikirim',
  shipping: 'Sedang Dikirim',
  partial: 'Sedang Dikirim',
  completed: 'Selesai',
  damaged: 'Selesai',
  cancelled: 'Ditolak',
};
const WEB_TO_PO = {
  'Menunggu Konfirmasi': 'pending',
  'Sedang Dikirim': 'shipping',
  Selesai: 'completed',
  Ditolak: 'cancelled',
};
const DISC_TO_WEB = { submitted: 'Menunggu Review', reviewed: 'Menunggu Review', resolved: 'Selesai', closed: 'Ditutup' };
const WEB_TO_DISC = { 'Menunggu Review': 'reviewed', Selesai: 'resolved', Ditutup: 'closed' };

const poWebStatus = (row) => {
  const d = toDate(row.expected_at);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (['approved', 'shipping'].includes(row.status) && d && d < today) return 'Overdue';
  return PO_TO_WEB[row.status] || row.status;
};

// ---------------------------------------------------------------- pembaca data
const supplierOut = (r) => ({
  id: r.id,
  kode: r.code || 'SUP-' + String(r.id).padStart(3, '0'),
  nama: r.name,
  email: r.email || '',
  tel: r.phone || '',
  kota: r.city || '',
  alamat: r.address || '',
  st: r.status || 'Aktif',
});

const productOut = (r) => ({
  id: r.id,
  sku: r.sku,
  nama: r.name,
  kategori: r.category || 'Green Bean',
  supplier: r.supplier_name,
  stok: Number(r.stock || 0),
  harga: Number(r.price || 0),
  unit: r.unit || 'kg',
});

const userOut = (r) => ({
  id: r.id,
  nama: r.name,
  email: r.email,
  lokasi: r.location || '',
  role: r.role,
  st: r.status || 'Aktif',
  gabung: fmtDate(r.created_at),
});

// Cache in-memory per instance, TTL 60 detik. Dihapus segera setelah supplier diubah lewat API ini.
let supplierCache = null;
const invalidateSuppliers = () => { supplierCache = null; };

async function loadSuppliers() {
  if (supplierCache && supplierCache.expires > Date.now()) return supplierCache.rows;
  const [rows] = await pool.query('SELECT * FROM suppliers ORDER BY id DESC');
  const mapped = rows.map(supplierOut);
  supplierCache = { rows: mapped, expires: Date.now() + SUPPLIER_CACHE_TTL_MS };
  return mapped;
}

async function loadProducts() {
  const [rows] = await pool.query(
    'SELECT p.*, s.name AS supplier_name FROM products p JOIN suppliers s ON s.id = p.supplier_id ORDER BY p.id DESC'
  );
  return rows.map(productOut);
}

// Manager/Admin melihat semua akun; role lain hanya melihat akunnya sendiri.
async function loadUsers(requester) {
  const canSeeAll = !!requester && MANAGERS.includes(requester.role);
  const [rows] = canSeeAll
    ? await pool.query('SELECT id, name, email, location, role, status, created_at FROM users ORDER BY id')
    : await pool.query('SELECT id, name, email, location, role, status, created_at FROM users WHERE id = ?', [requester ? requester.id : 0]);
  return rows.map(userOut);
}

async function loadPos(onlyNumber) {
  const [pos] = await pool.query(
    `SELECT po.*, s.name AS supplier_name FROM purchase_orders po JOIN suppliers s ON s.id = po.supplier_id
      ${onlyNumber ? 'WHERE po.po_number = ?' : ''} ORDER BY po.ordered_at DESC, po.id DESC`,
    onlyNumber ? [onlyNumber] : []
  );
  if (!pos.length) return [];
  const ids = pos.map((p) => p.id);
  const [items] = await pool.query(
    `SELECT i.po_id, i.quantity, i.unit_price, p.name, p.sku, p.unit
       FROM purchase_order_items i JOIN products p ON p.id = i.product_id WHERE i.po_id IN (?) ORDER BY i.id`,
    [ids]
  );
  const [logs] = await pool.query(
    `SELECT l.po_id, l.action, l.note, l.created_at, u.name AS who
       FROM purchase_order_logs l LEFT JOIN users u ON u.id = l.user_id WHERE l.po_id IN (?) ORDER BY l.id`,
    [ids]
  );
  return pos.map((p) => ({
    id: p.po_number,
    sup: p.supplier_name,
    tgl: fmtDate(p.ordered_at),
    due: fmtDate(p.expected_at),
    dueDate: isoDate(p.expected_at),
    st: poWebStatus(p),
    eta: p.expected_at ? fmtDate(p.expected_at) : '-',
    items: items
      .filter((i) => i.po_id === p.id)
      .map((i) => ({ n: i.name, s: i.sku, q: Number(i.quantity), p: Number(i.unit_price), u: i.unit })),
    logs: logs
      .filter((l) => l.po_id === p.id)
      .map((l) => ({ t: l.note || l.action, who: l.who || 'Sistem', ts: fmtDateTime(l.created_at) })),
    subtotal: Number(p.subtotal),
    tax: Number(p.tax),
    total: Number(p.total),
  }));
}

async function loadDiscrepancies(onlyNumber) {
  const [rows] = await pool.query(
    `SELECT d.id, d.disc_number, d.type, d.qty_problem, d.qty_good, d.description,
            d.photo_name, d.photo_data IS NOT NULL AS has_photo_blob, d.status, d.reported_by,
            d.loss, d.qty_label, d.reported_label, d.created_at,
            po.po_number, s.name AS supplier_name, p.name AS product_name, p.unit, i.unit_price, u.name AS reporter
       FROM discrepancies d
       JOIN purchase_orders po ON po.id = d.po_id
       JOIN suppliers s ON s.id = po.supplier_id
       JOIN purchase_order_items i ON i.id = d.po_item_id
       JOIN products p ON p.id = i.product_id
       LEFT JOIN users u ON u.id = d.reported_by
      ${onlyNumber ? 'WHERE d.disc_number = ?' : ''}
      ORDER BY d.created_at DESC, d.id DESC`,
    onlyNumber ? [onlyNumber] : []
  );
  return rows.map((d) => ({
    id: d.disc_number,
    po: d.po_number,
    sup: d.supplier_name,
    jenis: d.type,
    tgl: fmtDate(d.created_at),
    st: DISC_TO_WEB[d.status] || d.status,
    desc: d.description || '',
    rugi: d.loss != null ? Number(d.loss) : Number(d.qty_problem) * Number(d.unit_price),
    qty: d.qty_label || `${d.qty_problem} ${d.unit}`,
    by: d.reported_label || d.reporter || '-',
    foto: d.photo_name && (d.has_photo_blob || uploads.exists(d.photo_name))
      ? '/uploads/' + d.photo_name
      : null,
  }));
}

module.exports = {
  MANAGERS, two, toDate, str, num,
  PO_TO_WEB, WEB_TO_PO, DISC_TO_WEB, WEB_TO_DISC, poWebStatus,
  supplierOut, productOut, userOut,
  loadSuppliers, invalidateSuppliers, loadProducts, loadUsers, loadPos, loadDiscrepancies,
};
