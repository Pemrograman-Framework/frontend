const assert = require('node:assert/strict')
const bcrypt = require('bcryptjs')
const express = require('express')
const { once } = require('node:events')
const test = require('node:test')

test('active auth API keeps web/mobile login, OTP email, reset, and session contracts', async (t) => {
  const usersPath = require.resolve('../prisma/users')
  const mailerPath = require.resolve('../utils/mailer')
  const savedUsersModule = require.cache[usersPath]
  const savedMailerModule = require.cache[mailerPath]
  const user = {
    id: 42,
    name: 'Ayu Patricia',
    email: 'ayu@example.test',
    role: 'Manager',
    location: 'Medan',
    status: 'Aktif',
    passwordHash: await bcrypt.hash('password123', 4),
  }
  const effects = { savedOtp: null, clearedOtp: null, sentOtp: null, resetHash: null, failEmail: false }
  const fakeUsers = {
    async findByEmail(email) {
      return email.toLowerCase() === user.email ? user : null
    },
    async findPasswordResetTarget(email) {
      return email.toLowerCase() === user.email ? { id: user.id } : null
    },
    async findById(id) {
      return id === user.id ? user : null
    },
    async saveOtp(id, otp) {
      assert.equal(id, user.id)
      effects.savedOtp = otp
      user.otpCode = otp
    },
    async findByValidOtp(email, otp) {
      return email === user.email && otp === user.otpCode ? { id: user.id } : null
    },
    async clearOtpIfMatch(id, otp) {
      effects.clearedOtp = { id, otp }
      if (user.otpCode === otp) user.otpCode = null
    },
    async resetPassword(id, hash) {
      assert.equal(id, user.id)
      effects.resetHash = hash
      user.passwordHash = hash
      user.otpCode = null
    },
  }
  const fakeMailer = {
    async sendPasswordResetCode(email, otp) {
      if (effects.failEmail) throw new Error('test SMTP failure')
      effects.sentOtp = { email, otp }
    },
  }

  require.cache[usersPath] = {
    id: usersPath,
    filename: usersPath,
    loaded: true,
    exports: fakeUsers,
  }
  require.cache[mailerPath] = {
    id: mailerPath,
    filename: mailerPath,
    loaded: true,
    exports: fakeMailer,
  }

  const router = require('../routes/auth')
  const app = express()
  app.use(express.json())
  app.use('/api/auth', router)
  app.use((error, _req, res, _next) => {
    res.status(error.status || 500).json({ status: 'error', message: error.message })
  })

  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    if (savedUsersModule) require.cache[usersPath] = savedUsersModule
    else delete require.cache[usersPath]
    if (savedMailerModule) require.cache[mailerPath] = savedMailerModule
    else delete require.cache[mailerPath]
    delete require.cache[require.resolve('../routes/auth')]
    delete require.cache[require.resolve('../middleware/auth')]
  })

  const baseUrl = `http://127.0.0.1:${server.address().port}/api/auth`
  const post = (path, body) => fetch(`${baseUrl}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

  const loginResponse = await post('login', { email: user.email, password: 'password123' })
  assert.equal(loginResponse.status, 200)
  const login = await loginResponse.json()
  assert.equal(login.status, 'success')
  assert.ok(login.token)
  assert.deepEqual(login.user, {
    id: 42,
    name: 'Ayu Patricia',
    email: 'ayu@example.test',
    role: 'Manager',
    location: 'Medan',
    nama: 'Ayu Patricia',
  })
  assert.match(loginResponse.headers.get('set-cookie'), /ab_session=/)

  const meResponse = await fetch(`${baseUrl}/me`, {
    headers: { Authorization: `Bearer ${login.token}` },
  })
  assert.equal(meResponse.status, 200)
  assert.equal((await meResponse.json()).user.role, 'Manager')

  const unknownEmail = await post('forgot', { email: 'missing@example.test' })
  assert.equal(unknownEmail.status, 200)
  assert.equal((await unknownEmail.json()).message, 'Jika email terdaftar, kode OTP telah dikirim.')

  effects.failEmail = true
  const loggedErrors = []
  const originalConsoleError = console.error
  console.error = (...args) => loggedErrors.push(args)
  let failedMail
  try {
    failedMail = await post('forgot', { email: user.email })
  } finally {
    console.error = originalConsoleError
  }
  assert.equal(failedMail.status, 502)
  assert.equal(loggedErrors.length, 1)
  assert.equal(effects.clearedOtp.id, user.id)
  assert.equal(effects.clearedOtp.otp, effects.savedOtp)
  effects.failEmail = false

  const forgotResponse = await post('forgot', { email: user.email })
  assert.equal(forgotResponse.status, 200)
  assert.deepEqual(effects.sentOtp, { email: user.email, otp: effects.savedOtp })
  assert.match(effects.sentOtp.otp, /^\d{4}$/)

  const verifyResponse = await post('verify-otp', { email: user.email, otp: effects.sentOtp.otp })
  assert.equal(verifyResponse.status, 200)
  const { resetToken } = await verifyResponse.json()
  assert.ok(resetToken)

  const resetResponse = await post('reset-password', { resetToken, password: 'newpassword123' })
  assert.equal(resetResponse.status, 200)
  assert.equal((await resetResponse.json()).status, 'success')
  assert.ok(await bcrypt.compare('newpassword123', effects.resetHash))
})
