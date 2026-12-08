const getPrismaClient = require('./client');
const { createUserRepository } = require('./user-repository');

/** @type {Promise<ReturnType<typeof createUserRepository>> | undefined} */
let repositoryPromise;

async function repository() {
  if (!repositoryPromise) {
    repositoryPromise = getPrismaClient().then(createUserRepository);
    repositoryPromise.catch(() => {
      repositoryPromise = undefined;
    });
  }
  return repositoryPromise;
}

module.exports = {
  /** @param {string} email */
  async findByEmail(email) {
    return (await repository()).findByEmail(email);
  },
  /** @param {string} email */
  async findPasswordResetTarget(email) {
    return (await repository()).findPasswordResetTarget(email);
  },
  /** @param {number} id */
  async findById(id) {
    return (await repository()).findById(id);
  },
  /**
   * @param {number} id
   * @param {string} otp
   */
  async saveOtp(id, otp) {
    return (await repository()).saveOtp(id, otp);
  },
  /**
   * @param {string} email
   * @param {string} otp
   */
  async findByValidOtp(email, otp) {
    return (await repository()).findByValidOtp(email, otp);
  },
  /**
   * @param {number} id
   * @param {string} otp
   */
  async clearOtpIfMatch(id, otp) {
    return (await repository()).clearOtpIfMatch(id, otp);
  },
  /**
   * @param {number} id
   * @param {string} passwordHash
   */
  async resetPassword(id, passwordHash) {
    return (await repository()).resetPassword(id, passwordHash);
  },
};
