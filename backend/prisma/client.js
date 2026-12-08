require('../config');

const connectionOptions = require('../database/connectionOptions');

const SINGLETON_KEY = '__annaBrewPrismaClientPromise__';

/**
 * @typedef {import('../../generated-runtime/prisma/client.js').PrismaClient} PrismaClient
 * @typedef {Promise<PrismaClient>} ClientPromise
 */

/** @returns {Promise<PrismaClient>} */
async function createClient() {
  const [{ PrismaClient }, { PrismaMariaDb }] = await Promise.all([
    import('../../generated-runtime/prisma/client.js'),
    import('@prisma/adapter-mariadb'),
  ]);
  const options = connectionOptions();
  const ssl = /** @type {import('mariadb').PoolConfig['ssl']} */ (
    options.ssl
      ? {
          ...options.ssl,
          minVersion: /** @type {import('node:tls').SecureVersion} */ ('TLSv1.2'),
        }
      : undefined
  );
  const poolConfig = /** @type {ConstructorParameters<typeof PrismaMariaDb>[0]} */ ({
    ...options,
    ssl: ssl || false,
    database: process.env.DB_NAME || 'anna_brew',
    connectionLimit: 10,
    acquireTimeout: 10_000,
  });
  const adapter = new PrismaMariaDb(poolConfig);
  return new PrismaClient({ adapter });
}

function getPrismaClient() {
  /** @type {typeof globalThis & { __annaBrewPrismaClientPromise__?: ClientPromise }} */
  const globalState = globalThis;
  if (!globalState[SINGLETON_KEY]) {
    const pending = createClient();
    globalState[SINGLETON_KEY] = pending;
    pending.catch(() => {
      if (globalState[SINGLETON_KEY] === pending) delete globalState[SINGLETON_KEY];
    });
  }
  return globalState[SINGLETON_KEY];
}

module.exports = getPrismaClient;
