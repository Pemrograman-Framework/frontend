const assert = require('node:assert/strict')
const test = require('node:test')
const { createUserRepository } = require('../prisma/user-repository')

function createFakePrisma() {
  const calls = []
  const prisma = {
    user: {
      findUnique: async (args) => {
        calls.push(['findUnique', args])
        return null
      },
      findFirst: async (args) => {
        calls.push(['findFirst', args])
        return null
      },
      update: async (args) => {
        calls.push(['update', args])
        return { id: args.where.id }
      },
      updateMany: async (args) => {
        calls.push(['updateMany', args])
        return { count: 1 }
      },
    },
  }
  return { prisma, calls }
}

test('Prisma auth lookups select only required user fields', async () => {
  const { prisma, calls } = createFakePrisma()
  const users = createUserRepository(prisma)

  await users.findByEmail('a@example.test')
  await users.findPasswordResetTarget('a@example.test')
  await users.findById(27)

  assert.deepEqual(calls, [
    ['findUnique', {
      where: { email: 'a@example.test' },
      select: {
        id: true, name: true, email: true, role: true, location: true, status: true,
        passwordHash: true,
      },
    }],
    ['findUnique', {
      where: { email: 'a@example.test' },
      select: { id: true },
    }],
    ['findUnique', {
      where: { id: 27 },
      select: { id: true, name: true, email: true, role: true, location: true, status: true },
    }],
  ])
})

test('OTP persistence keeps the existing ten-minute lifetime and expiration comparison', async () => {
  const { prisma, calls } = createFakePrisma()
  const users = createUserRepository(prisma)
  const now = new Date('2026-12-08T12:00:00.000Z')

  await users.saveOtp(3, '0427', now)
  await users.findByValidOtp('a@example.test', '0427', now)

  assert.equal(calls[0][1].data.otpCode, '0427')
  assert.equal(calls[0][1].data.otpExpiresAt.toISOString(), '2026-12-08T12:10:00.000Z')
  assert.deepEqual(calls[1][1].where, {
    email: 'a@example.test',
    otpCode: '0427',
    otpExpiresAt: { gt: now },
  })
})

test('failed email cleanup is conditional and password reset clears the OTP atomically', async () => {
  const { prisma, calls } = createFakePrisma()
  const users = createUserRepository(prisma)

  await users.clearOtpIfMatch(3, '0427')
  await users.resetPassword(3, 'bcrypt-hash')

  assert.deepEqual(calls[0], ['updateMany', {
    where: { id: 3, otpCode: '0427' },
    data: { otpCode: null, otpExpiresAt: null },
  }])
  assert.deepEqual(calls[1], ['updateMany', {
    where: { id: 3 },
    data: { passwordHash: 'bcrypt-hash', otpCode: null, otpExpiresAt: null },
  }])
})
