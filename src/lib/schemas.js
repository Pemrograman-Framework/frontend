import { z } from 'zod'

// Skema validasi form (Zod) dipakai bersama React Hook Form lewat zodResolver.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const clean = (v) => (v == null ? '' : String(v).trim())
const required = (label) => `Kolom ${label.toLowerCase()} belum diisi.`

const text = (label, max = 255) =>
  z.preprocess(clean, z.string().min(1, required(label)).max(max, `${label} maksimal ${max} karakter.`))
const optionalText = (max = 255) => z.preprocess(clean, z.string().max(max, `Maksimal ${max} karakter.`))
const email = (label) =>
  z.preprocess(clean, z.string().min(1, required(label)).regex(EMAIL_RE, 'Format email tidak valid.'))
const nonNegative = (label) =>
  text(label).refine((v) => Number.isFinite(Number(v)) && Number(v) >= 0, `${label} tidak valid.`)

export const supplierSchema = z.object({
  nama: text('Nama Supplier', 150),
  kode: text('Kode Supplier', 30),
  email: email('Email'),
  tel: text('Nomor Telepon', 40),
  kota: text('Kota / Provinsi', 100),
  alamat: optionalText(255),
  st: optionalText(20),
})

export const productSchema = z.object({
  nama: text('Nama Produk', 150),
  sku: text('SKU', 50),
  kategori: optionalText(60),
  supplier: text('Supplier', 150),
  harga: nonNegative('Harga Satuan (per Kg)'),
  stok: nonNegative('Stok Tersedia (Kg)'),
})

export const userSchema = z.object({
  nama: text('Nama Lengkap', 100),
  email: email('Alamat Email'),
  lokasi: text('Lokasi', 100),
  role: text('Role', 60),
  st: optionalText(20),
})

export const loginSchema = z.object({
  email: z.preprocess(clean, z.string().regex(EMAIL_RE, 'Pastikan format email sudah benar.')),
  password: z.preprocess((v) => (v == null ? '' : String(v)), z.string().min(1, 'Kata sandi wajib diisi.')),
})

export const forgotEmailSchema = z.object({
  email: z.preprocess(clean, z.string().regex(EMAIL_RE, 'Masukkan alamat email dengan format yang benar.')),
})

export const otpSchema = z.object({
  otp: z.preprocess(clean, z.string().regex(/^\d{4}$/, 'Masukkan kode OTP 4 digit.')),
})

export const newPasswordSchema = z
  .object({
    password: z.string().min(8, 'Gunakan password minimal 8 karakter.'),
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: 'Konfirmasi password tidak sama.',
    path: ['confirmPassword'],
  })

// Ambil pesan error pertama dari hasil safeParse, atau '' bila valid.
export const firstError = (schema, value) => {
  const result = schema.safeParse(value)
  return result.success ? '' : result.error.issues[0].message
}
