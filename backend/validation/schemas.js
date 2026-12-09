// Skema validasi input API (Zod). Fungsi Zod bersifat synchronous; pemanggil tetap async.
const { z } = require('zod');
const { httpError } = require('../utils/http');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLES = ['Admin', 'Manager', 'Staff', 'Staff Gudang'];

// null/undefined -> '', angka -> string, lalu trim
const clean = (v) => (v == null ? '' : typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : v);

const text = (max, requiredMessage) => {
  let s = z.string().max(max, `Maksimal ${max} karakter.`);
  if (requiredMessage) s = s.min(1, requiredMessage);
  return z.preprocess(clean, s);
};

const emailText = (max, { required = false } = {}) =>
  z.preprocess(
    (v) => {
      const c = clean(v);
      return typeof c === 'string' ? c.toLowerCase() : c;
    },
    z
      .string()
      .max(max, `Maksimal ${max} karakter.`)
      .refine((v) => (required ? EMAIL_RE.test(v) : !v || EMAIL_RE.test(v)), 'Format email tidak valid.')
  );

// Angka >= 0. Nilai kosong dianggap 0 (perilaku lama); bukan angka dipetakan ke -1 agar ditolak.
const nonNegative = (message) =>
  z.preprocess((v) => {
    const n = v === '' || v == null ? 0 : Number(v);
    return Number.isFinite(n) ? n : -1;
  }, z.number().min(0, message));

const status = z.preprocess((v) => (v === 'Nonaktif' ? 'Nonaktif' : 'Aktif'), z.enum(['Aktif', 'Nonaktif']));

const supplierSchema = z.object({
  nama: text(150, 'Nama supplier wajib diisi.'),
  kode: text(30),
  email: emailText(150),
  tel: text(40),
  kota: text(100),
  alamat: text(255),
  st: status,
});

const productSchema = z.object({
  nama: text(150, 'Nama produk wajib diisi.'),
  sku: text(50, 'SKU wajib diisi.'),
  kategori: text(60),
  supplier: text(150),
  harga: nonNegative('Harga tidak valid.'),
  stok: nonNegative('Stok tidak valid.'),
});

const userSchema = z.object({
  nama: text(100, 'Nama wajib diisi.'),
  email: emailText(150, { required: true }),
  lokasi: text(100),
  role: z.preprocess((v) => clean(v) || 'Staff', z.enum(ROLES, 'Role tidak valid.')),
  st: status,
});

const poCreateSchema = z.object({
  sup: text(150, 'Supplier wajib dipilih.'),
  dueDate: z.any().optional(),
  items: z
    .array(
      z.object({
        s: z.preprocess(clean, z.string().min(1, 'Jumlah harus berupa bilangan bulat lebih dari 0.')),
        q: z.preprocess(
          (v) => (v === '' || v == null ? 0 : Number(v)),
          z.number().int('Jumlah harus berupa bilangan bulat lebih dari 0.').positive('Jumlah harus berupa bilangan bulat lebih dari 0.')
        ),
      }),
      'Minimal 1 item harus ditambahkan.'
    )
    .min(1, 'Minimal 1 item harus ditambahkan.'),
});

const poUpdateSchema = z.object({
  st: z.any().optional(),
  logs: z.array(z.object({ t: z.any().optional() })).optional(),
});

const discrepancyUpdateSchema = z.object({
  st: z.enum(['Menunggu Review', 'Selesai', 'Ditutup'], 'Status tidak valid.'),
});

const passwordSchema = z.object({
  password: z.string('Gunakan password minimal 8 karakter.').min(8, 'Gunakan password minimal 8 karakter.'),
});

const loginSchema = z.object({
  email: z.preprocess(clean, z.string().regex(EMAIL_RE, 'Email tidak valid. Contoh: aliyah@gmail.com.')),
  password: z.preprocess(
    (v) => (v == null ? '' : String(v)),
    z.string().min(8, 'Kata sandi minimal 8 karakter.')
  ),
});

// Parse body. Gagal -> HTTP 422 dengan pesan pertama dan daftar error per field.
function parse(schema, body) {
  const result = schema.safeParse(body && typeof body === 'object' ? body : {});
  if (result.success) return result.data;
  const errors = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join('.') || '_';
    if (!errors[key]) errors[key] = issue.message;
  }
  throw httpError(422, result.error.issues[0].message, { errors });
}

module.exports = {
  EMAIL_RE,
  ROLES,
  supplierSchema,
  productSchema,
  userSchema,
  poCreateSchema,
  poUpdateSchema,
  discrepancyUpdateSchema,
  passwordSchema,
  loginSchema,
  parse,
};
