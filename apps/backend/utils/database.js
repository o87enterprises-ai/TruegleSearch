// PostgreSQL Database Utility for Truegle Backend
// Provides the same interface as the original MongoDB implementation
const { query: pgQuery } = require('../db/connection');

class Database {
  constructor() {
    this.isConnected = false;
    this.connection = null;
  }

  async connect() {
    if (this.isConnected) {
      return this.connection;
    }

    try {
      // Test connection
      await pgQuery('SELECT NOW() as current_time');
      console.log('✅ PostgreSQL connected successfully');

      // Ensure users table exists
      const User = require('../models/User');
      await User.createTable();
      console.log('✅ Users table verified/created');

      this.isConnected = true;
      return this.connection;
    } catch (error) {
      console.error('❌ PostgreSQL connection failed:', error.message);
      throw error;
    }
  }

  async disconnect() {
    // The pool will handle disconnection via process handlers
    this.isConnected = false;
    console.log('✅ PostgreSQL disconnected');
  }

  getConnection() {
    return this.connection;
  }

  getStatus() {
    // Return a status object similar to MongoDB
    return {
      connected: this.isConnected,
      readyState: this.isConnected ? 1 : 0, // 1 for connected, 0 for disconnected
      host: process.env.DATABASE_URL ? 'PostgreSQL' : 'not connected',
      name: process.env.DATABASE_URL ? 'truegle_db' : 'not connected',
    };
  }

  // Health check method
  // Deliberately no query: Render polls /api/health every few seconds, which kept
  // Neon from ever suspending and burned its monthly compute allowance. Reports
  // whether the boot-time connection worked.
  async healthCheck() {
    return { status: this.isConnected ? 'healthy' : 'disconnected' };
  }
}

// Create singleton instance
const database = new Database();

// Graceful shutdown handling
process.on('SIGINT', async () => {
  console.log('\n🛑 Received SIGINT. Closing database connection...');
  await database.disconnect();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('\n🛑 Received SIGTERM. Closing database connection...');
  await database.disconnect();
  process.exit(0);
});

module.exports = database;