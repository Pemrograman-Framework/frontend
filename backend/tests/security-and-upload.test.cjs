const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const test = require('node:test')
const { requireRole, toAppRole } = require('../middleware/auth')
const { parseImage } = require('../utils/uploads')
const purchaseOrders = require('../routes/purchaseOrders')

const asDataUrl = (mime, bytes) => `data:${mime};base64,${bytes.toString('base64')}`
const expectRejected = (value) => assert.throws(() => parseImage(value), (error) => error.status === 422)

test('accepts supported image types only when their signatures match', () => {
  const images = [
    ['image/jpeg', Buffer.from([0xff, 0xd8, 0xff, 0x00])],
    ['image/jpg', Buffer.from([0xff, 0xd8, 0xff, 0x00])],
    ['image/png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
    ['image/webp', Buffer.from('RIFF0000WEBP')],
  ]

  for (const [mime, bytes] of images) {
    const result = parseImage(asDataUrl(mime, bytes))
    assert.equal(result.mimeType, mime)
    assert.deepEqual(result.buffer, bytes)
  }
})

test('rejects empty, malformed, oversized, unsupported, and MIME-spoofed images', () => {
  expectRejected('')
  expectRejected('data:image/png;base64,')
  expectRejected('data:image/png;base64,abcd===')
  expectRejected(asDataUrl('image/gif', Buffer.from('GIF89a')))
  expectRejected(asDataUrl('image/png', Buffer.from([0xff, 0xd8, 0xff])))

  const oversized = Buffer.alloc(3 * 1024 * 1024 + 1)
  oversized.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  expectRejected(asDataUrl('image/png', oversized))
})

test('allows an omitted optional image but rejects a supplied empty value', () => {
  assert.equal(parseImage(null), null)
  expectRejected('')
})

test('accepts a valid image at the configured 3 MiB boundary', () => {
  const maximum = Buffer.alloc(3 * 1024 * 1024)
  maximum.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  assert.equal(parseImage(asDataUrl('image/png', maximum)).buffer.length, maximum.length)
})

test('role guard permits authorized roles and returns a safe 403 for others', () => {
  const guard = requireRole('Admin', 'Manager')
  let nextCalled = false
  guard({ user: { role: 'Manager' } }, {}, () => { nextCalled = true })
  assert.equal(nextCalled, true)

  let statusCode
  let body
  const response = {
    status(code) {
      statusCode = code
      return this
    },
    json(value) {
      body = value
      return this
    },
  }
  guard({ user: { role: 'Staff' } }, response, () => assert.fail('denied role reached handler'))
  assert.equal(statusCode, 403)
  assert.equal(body.status, 'error')
  assert.match(body.message, /tidak memiliki izin/i)
})

test('known and legacy role names are preserved for identity without authorizing unknown roles', () => {
  assert.equal(toAppRole('Manager'), 'Manager')
  assert.equal(toAppRole('Staff Gudang'), 'Staff Gudang')
  assert.equal(toAppRole('Legacy Auditor'), 'Legacy Auditor')

  const guard = requireRole('Admin', 'Manager')
  let nextCalled = false
  let statusCode
  guard(
    { user: { id: 8, name: 'Legacy', role: toAppRole('Legacy Auditor') } },
    { status(code) { statusCode = code; return this }, json() { return this } },
    () => { nextCalled = true },
  )
  assert.equal(statusCode, 403)
  assert.equal(nextCalled, false)
})

test('purchase-order mutations enforce manager and receiving roles', () => {
  const routeGuard = (path) => {
    const layer = purchaseOrders.stack.find((candidate) => candidate.route && candidate.route.path === path)
    assert.ok(layer, `expected route ${path}`)
    return layer.route.stack[0].handle
  }
  const check = (guard, role) => {
    let statusCode = 200
    let nextCalled = false
    const response = {
      status(code) {
        statusCode = code
        return this
      },
      json() {
        return this
      },
    }
    guard({ user: { role } }, response, () => { nextCalled = true })
    return { statusCode, nextCalled }
  }

  assert.deepEqual(check(routeGuard('/:id(\\d+)/status'), 'Staff'), { statusCode: 403, nextCalled: false })
  assert.deepEqual(check(routeGuard('/:id(\\d+)/status'), 'Manager'), { statusCode: 200, nextCalled: true })
  assert.deepEqual(check(routeGuard('/:id(\\d+)/receive'), 'Staff'), { statusCode: 403, nextCalled: false })
  assert.deepEqual(check(routeGuard('/:id(\\d+)/receive'), 'Staff Gudang'), { statusCode: 200, nextCalled: true })
})

test('production configuration refuses missing JWT and initial-user secrets', () => {
  const result = spawnSync(process.execPath, ['-e', "require('./backend/config.js')"], {
    cwd: process.cwd(),
    encoding: 'utf8',
    env: {
      ...process.env,
      NODE_ENV: 'production',
      JWT_SECRET: '',
      DEFAULT_USER_PASSWORD: '',
    },
  })

  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /JWT_SECRET must be set/i)
})
