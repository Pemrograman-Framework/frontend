const USER_FIELDS = {
  id: true,
  name: true,
  email: true,
  role: true,
  location: true,
  status: true,
};

/**
 * @param {import('../../generated-runtime/prisma/client.js').PrismaClient} prisma
 */
function createUserRepository(prisma) {
  return {
    /** @param {string} email */
    findByEmail(email) {
      return prisma.user.findUnique({
        where: { email },
        select: { ...USER_FIELDS, passwordHash: true },
      });
    },

    /** @param {string} email */
    findPasswordResetTarget(email) {
      return prisma.user.findUnique({
        where: { email },
        select: { id: true },
      });
    },

    /** @param {number} id */
    findById(id) {
      return prisma.user.findUnique({
        where: { id },
        select: USER_FIELDS,
      });
    },

    /**
     * @param {number} id
     * @param {string} otp
     * @param {Date} [now]
     */
    saveOtp(id, otp, now = new Date()) {
      return prisma.user.update({
        where: { id },
        data: {
          otpCode: otp,
          otpExpiresAt: new Date(now.getTime() + 10 * 60 * 1000),
        },
        select: { id: true },
      });
    },

    /**
     * @param {string} email
     * @param {string} otp
     * @param {Date} [now]
     */
    findByValidOtp(email, otp, now = new Date()) {
      return prisma.user.findFirst({
        where: {
          email,
          otpCode: otp,
          otpExpiresAt: { gt: now },
        },
        select: { id: true },
      });
    },

    /**
     * @param {number} id
     * @param {string} otp
     */
    clearOtpIfMatch(id, otp) {
      return prisma.user.updateMany({
        where: { id, otpCode: otp },
        data: { otpCode: null, otpExpiresAt: null },
      });
    },

    /**
     * @param {number} id
     * @param {string} passwordHash
     */
    resetPassword(id, passwordHash) {
      return prisma.user.updateMany({
        where: { id },
        data: {
          passwordHash,
          otpCode: null,
          otpExpiresAt: null,
        },
      });
    },
  };
}

module.exports = { createUserRepository };
