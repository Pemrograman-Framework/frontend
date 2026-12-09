const assert = require('node:assert/strict')
const test = require('node:test')
const schemas = require('../validation/schemas')
const { envelope } = require('../utils/response')

const rejects = (schema, body, message) =>
  assert.throws(() => schemas.parse(schema, body), (e) => e.status === 422 && (!message || e.message === message))

test('supplier schema trims, defaults and rejects invalid input with 422', () => {
  const ok = schemas.parse(schemas.supplierSchema, { nama: '  PT Kopi  ', email: 'A@b.co', st: 'xyz' })
  assert.equal(ok.nama, 'PT Kopi')
  assert.equal(ok.email, 'a@b.co')
  assert.equal(ok.st, 'Aktif')
  assert.equal(ok.kode, '')
  rejects(schemas.supplierSchema, {}, 'Nama supplier wajib diisi.')
  rejects(schemas.supplierSchema, { nama: 'x', email: 'bukan-email' }, 'Format email tidak valid.')
  rejects(schemas.supplierSchema, { nama: 'x'.repeat(151) })
})

test('product schema validates numbers', () => {
  const ok = schemas.parse(schemas.productSchema, { nama: 'Arabica', sku: 'SKU-1', harga: '1000', stok: 5, supplier: 'S' })
  assert.equal(ok.harga, 1000)
  assert.equal(ok.stok, 5)
  rejects(schemas.productSchema, { nama: 'a', sku: 'b', harga: 'abc' }, 'Harga tidak valid.')
  rejects(schemas.productSchema, { nama: 'a', sku: 'b', harga: 1, stok: -1 }, 'Stok tidak valid.')
  rejects(schemas.productSchema, { nama: 'a', harga: 1 }, 'SKU wajib diisi.')
})

test('user schema only accepts known roles and defaults to Staff', () => {
  assert.equal(schemas.parse(schemas.userSchema, { nama: 'A', email: 'a@b.co' }).role, 'Staff')
  assert.equal(schemas.parse(schemas.userSchema, { nama: 'A', email: 'a@b.co', role: 'Admin' }).role, 'Admin')
  rejects(schemas.userSchema, { nama: 'A', email: 'a@b.co', role: 'Superuser' })
  rejects(schemas.userSchema, { nama: 'A', email: 'salah' }, 'Format email tidak valid.')
})

test('purchase order and discrepancy schemas', () => {
  const ok = schemas.parse(schemas.poCreateSchema, { sup: 'S', items: [{ s: 'SKU-1', q: '3' }] })
  assert.deepEqual(ok.items, [{ s: 'SKU-1', q: 3 }])
  rejects(schemas.poCreateSchema, { items: [{ s: 'a', q: 1 }] }, 'Supplier wajib dipilih.')
  rejects(schemas.poCreateSchema, { sup: 'S', items: [] }, 'Minimal 1 item harus ditambahkan.')
  rejects(schemas.poCreateSchema, { sup: 'S', items: [{ s: 'a', q: 1.5 }] }, 'Jumlah harus berupa bilangan bulat lebih dari 0.')
  rejects(schemas.poCreateSchema, { sup: 'S', items: [{ s: 'a', q: 0 }] })
  rejects(schemas.discrepancyUpdateSchema, { st: 'Aneh' }, 'Status tidak valid.')
  assert.equal(schemas.parse(schemas.discrepancyUpdateSchema, { st: 'Selesai' }).st, 'Selesai')
})

test('login and password schemas keep their messages', () => {
  assert.equal(schemas.loginSchema.safeParse({ email: 'a@b.co', password: '12345678' }).success, true)
  const bad = schemas.loginSchema.safeParse({ email: 'x', password: '1' })
  assert.equal(bad.success, false)
  assert.deepEqual(bad.error.issues.map((i) => i.path[0]).sort(), ['email', 'password'])
  rejects(schemas.passwordSchema, { password: 'short' }, 'Gunakan password minimal 8 karakter.')
  rejects(schemas.passwordSchema, {}, 'Gunakan password minimal 8 karakter.')
})

test('response envelope adds success/data/error and keeps legacy keys', () => {
  const ok = envelope(200, { status: 'success', items: [1], total: 1 })
  assert.equal(ok.success, true)
  assert.equal(ok.status, 'success')
  assert.deepEqual(ok.items, [1])
  assert.deepEqual(ok.data, { items: [1], total: 1 })
  assert.equal(ok.error, null)

  const bad = envelope(422, { status: 'error', message: 'Gagal', errors: { a: 'x' }, request_id: 'r1' })
  assert.equal(bad.success, false)
  assert.equal(bad.message, 'Gagal')
  assert.equal(bad.data, null)
  assert.deepEqual(bad.error, { message: 'Gagal', details: { a: 'x' }, requestId: 'r1' })

  assert.equal(envelope(400, { error: 'Pesan kosong.' }).error.message, 'Pesan kosong.')
  assert.deepEqual(envelope(200, [1, 2]), [1, 2])
})

test('users are filtered by role and supplier list is cached for 60 seconds', async () => {
  const calls = []
  const fakePool = {
    query: async (sql, params) => {
      calls.push([sql, params])
      if (/FROM users/.test(sql)) return [[{ id: params ? params[0] : 1, name: 'N', email: 'e', role: 'Staff', created_at: new Date() }]]
      return [[{ id: 1, name: 'Sup', code: 'SUP-001' }]]
    },
  }
  const dbPath = require.resolve('../db')
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool }
  const dal = require('../dal/dataAccess')

  await dal.loadUsers({ id: 7, role: 'Staff' })
  assert.match(calls[0][0], /WHERE id = \?/)
  assert.deepEqual(calls[0][1], [7])
  calls.length = 0
  await dal.loadUsers({ id: 1, role: 'Manager' })
  assert.doesNotMatch(calls[0][0], /WHERE/)

  calls.length = 0
  await dal.loadSuppliers()
  await dal.loadSuppliers()
  assert.equal(calls.length, 1)
  dal.invalidateSuppliers()
  await dal.loadSuppliers()
  assert.equal(calls.length, 2)
})
