const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');

test('Vercel health endpoint does not run the mutating database bootstrap', async () => {
  const previousVercel = process.env.VERCEL;
  const bootstrapPath = require.resolve('../database/bootstrap');
  const previousBootstrap = require.cache[bootstrapPath];
  const serverPath = require.resolve('../server');
  let server;

  process.env.VERCEL = '1';
  require.cache[bootstrapPath] = {
    exports: {
      bootstrap() {
        throw new Error('Database bootstrap must not run on Vercel.');
      },
    },
  };
  delete require.cache[serverPath];

  try {
    const handler = require('../server');
    server = http.createServer(handler);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });

    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const response = await fetch(`http://127.0.0.1:${address.port}/`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      status: 'success',
      message: 'Backend Anna Brew Berjalan',
    });
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    delete require.cache[serverPath];
    if (previousBootstrap) require.cache[bootstrapPath] = previousBootstrap;
    else delete require.cache[bootstrapPath];
    if (previousVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previousVercel;
  }
});
