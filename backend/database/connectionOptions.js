module.exports = () => {
  const ca = process.env.DB_SSL_CA
    ? process.env.DB_SSL_CA.replace(/\\n/g, '\n')
    : undefined;
  const sslEnabled = process.env.DB_SSL === 'true' || Boolean(ca);

  return {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    ...(sslEnabled
      ? {
          ssl: {
            minVersion: 'TLSv1.2',
            rejectUnauthorized: true,
            ...(ca ? { ca } : {}),
          },
        }
      : {}),
  };
};
