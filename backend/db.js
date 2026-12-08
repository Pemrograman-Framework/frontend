require('./config');
const mysql = require('mysql2/promise');
const connectionOptions = require('./database/connectionOptions');

const pool = mysql.createPool({
  ...connectionOptions(),
  database: process.env.DB_NAME || 'anna_brew',
  waitForConnections: true,
  connectionLimit: 10,
  decimalNumbers: true, // DECIMAL dikembalikan sebagai number, bukan string
});

module.exports = pool;
