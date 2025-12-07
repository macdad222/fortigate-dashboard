import Database from 'better-sqlite3';
import path from 'path';
import type { BandwidthRecord, SDWanRecord, ClientCountRecord, TimeRange } from './types';

// Database file path - use environment variable or default
const DB_PATH = process.env.DATABASE_PATH || path.join(process.cwd(), 'data', 'fortigate.db');

// Singleton database instance
let db: Database.Database | null = null;

function getDatabase(): Database.Database {
  if (!db) {
    // Ensure directory exists
    const dir = path.dirname(DB_PATH);
    const fs = require('fs');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    initializeSchema();
  }
  return db;
}

function initializeSchema() {
  const database = db!;

  // Interface bandwidth samples
  database.exec(`
    CREATE TABLE IF NOT EXISTS bandwidth_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
      interface TEXT NOT NULL,
      rx_bytes INTEGER DEFAULT 0,
      tx_bytes INTEGER DEFAULT 0,
      rx_rate REAL DEFAULT 0,
      tx_rate REAL DEFAULT 0
    )
  `);

  // SD-WAN health samples
  database.exec(`
    CREATE TABLE IF NOT EXISTS sdwan_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
      interface TEXT NOT NULL,
      latency REAL DEFAULT 0,
      jitter REAL DEFAULT 0,
      packet_loss REAL DEFAULT 0,
      status TEXT DEFAULT 'unknown'
    )
  `);

  // Client count samples
  database.exec(`
    CREATE TABLE IF NOT EXISTS client_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
      wifi_clients INTEGER DEFAULT 0,
      switch_clients INTEGER DEFAULT 0
    )
  `);

  // Create indexes for faster queries
  database.exec(`
    CREATE INDEX IF NOT EXISTS idx_bandwidth_timestamp ON bandwidth_history(timestamp);
    CREATE INDEX IF NOT EXISTS idx_bandwidth_interface ON bandwidth_history(interface);
    CREATE INDEX IF NOT EXISTS idx_sdwan_timestamp ON sdwan_history(timestamp);
    CREATE INDEX IF NOT EXISTS idx_sdwan_interface ON sdwan_history(interface);
    CREATE INDEX IF NOT EXISTS idx_client_timestamp ON client_history(timestamp);
  `);
}

// Insert functions
export function insertBandwidthRecord(
  interfaceName: string,
  rxBytes: number,
  txBytes: number,
  rxRate: number,
  txRate: number
) {
  const database = getDatabase();
  const stmt = database.prepare(`
    INSERT INTO bandwidth_history (interface, rx_bytes, tx_bytes, rx_rate, tx_rate)
    VALUES (?, ?, ?, ?, ?)
  `);
  return stmt.run(interfaceName, rxBytes, txBytes, rxRate, txRate);
}

export function insertSDWanRecord(
  interfaceName: string,
  latency: number,
  jitter: number,
  packetLoss: number,
  status: string
) {
  const database = getDatabase();
  const stmt = database.prepare(`
    INSERT INTO sdwan_history (interface, latency, jitter, packet_loss, status)
    VALUES (?, ?, ?, ?, ?)
  `);
  return stmt.run(interfaceName, latency, jitter, packetLoss, status);
}

export function insertClientCount(wifiClients: number, switchClients: number) {
  const database = getDatabase();
  const stmt = database.prepare(`
    INSERT INTO client_history (wifi_clients, switch_clients)
    VALUES (?, ?)
  `);
  return stmt.run(wifiClients, switchClients);
}

// Time range helper
function getTimeRangeSQL(range: TimeRange): string {
  const ranges: Record<TimeRange, string> = {
    '1h': "datetime('now', '-1 hour')",
    '6h': "datetime('now', '-6 hours')",
    '24h': "datetime('now', '-24 hours')",
    '7d': "datetime('now', '-7 days')",
    '30d': "datetime('now', '-30 days')",
  };
  return ranges[range];
}

// Query functions
export function getBandwidthHistory(
  range: TimeRange = '24h',
  interfaceName?: string
): BandwidthRecord[] {
  const database = getDatabase();
  const timeSQL = getTimeRangeSQL(range);
  
  let query = `
    SELECT id, datetime(timestamp) as timestamp, interface, rx_bytes, tx_bytes, rx_rate, tx_rate
    FROM bandwidth_history
    WHERE timestamp >= ${timeSQL}
  `;
  
  if (interfaceName) {
    query += ` AND interface = ?`;
    query += ` ORDER BY timestamp ASC`;
    const stmt = database.prepare(query);
    return stmt.all(interfaceName) as BandwidthRecord[];
  }
  
  query += ` ORDER BY timestamp ASC`;
  const stmt = database.prepare(query);
  return stmt.all() as BandwidthRecord[];
}

export function getSDWanHistory(
  range: TimeRange = '24h',
  interfaceName?: string
): SDWanRecord[] {
  const database = getDatabase();
  const timeSQL = getTimeRangeSQL(range);
  
  let query = `
    SELECT id, datetime(timestamp) as timestamp, interface, latency, jitter, packet_loss, status
    FROM sdwan_history
    WHERE timestamp >= ${timeSQL}
  `;
  
  if (interfaceName) {
    query += ` AND interface = ?`;
    query += ` ORDER BY timestamp ASC`;
    const stmt = database.prepare(query);
    return stmt.all(interfaceName) as SDWanRecord[];
  }
  
  query += ` ORDER BY timestamp ASC`;
  const stmt = database.prepare(query);
  return stmt.all() as SDWanRecord[];
}

export function getClientHistory(range: TimeRange = '24h'): ClientCountRecord[] {
  const database = getDatabase();
  const timeSQL = getTimeRangeSQL(range);
  
  const query = `
    SELECT id, datetime(timestamp) as timestamp, wifi_clients, switch_clients
    FROM client_history
    WHERE timestamp >= ${timeSQL}
    ORDER BY timestamp ASC
  `;
  
  const stmt = database.prepare(query);
  return stmt.all() as ClientCountRecord[];
}

// Get aggregated data for longer time ranges
export function getAggregatedBandwidth(
  range: TimeRange,
  interfaceName?: string
): BandwidthRecord[] {
  const database = getDatabase();
  const timeSQL = getTimeRangeSQL(range);
  
  // For longer ranges, aggregate by hour
  const groupBy = range === '7d' || range === '30d' 
    ? "strftime('%Y-%m-%d %H:00:00', timestamp)"
    : "strftime('%Y-%m-%d %H:%M:00', timestamp)";
  
  let query = `
    SELECT 
      0 as id,
      ${groupBy} as timestamp,
      interface,
      AVG(rx_bytes) as rx_bytes,
      AVG(tx_bytes) as tx_bytes,
      AVG(rx_rate) as rx_rate,
      AVG(tx_rate) as tx_rate
    FROM bandwidth_history
    WHERE timestamp >= ${timeSQL}
  `;
  
  if (interfaceName) {
    query += ` AND interface = ?`;
    query += ` GROUP BY ${groupBy}, interface ORDER BY timestamp ASC`;
    const stmt = database.prepare(query);
    return stmt.all(interfaceName) as BandwidthRecord[];
  }
  
  query += ` GROUP BY ${groupBy}, interface ORDER BY timestamp ASC`;
  const stmt = database.prepare(query);
  return stmt.all() as BandwidthRecord[];
}

// Cleanup old data (keep 30 days)
export function cleanupOldData() {
  const database = getDatabase();
  
  database.exec(`
    DELETE FROM bandwidth_history WHERE timestamp < datetime('now', '-30 days');
    DELETE FROM sdwan_history WHERE timestamp < datetime('now', '-30 days');
    DELETE FROM client_history WHERE timestamp < datetime('now', '-30 days');
  `);
}

// Get latest records for each interface
export function getLatestBandwidth(): BandwidthRecord[] {
  const database = getDatabase();
  
  const query = `
    SELECT b.id, datetime(b.timestamp) as timestamp, b.interface, b.rx_bytes, b.tx_bytes, b.rx_rate, b.tx_rate
    FROM bandwidth_history b
    INNER JOIN (
      SELECT interface, MAX(timestamp) as max_ts
      FROM bandwidth_history
      GROUP BY interface
    ) latest ON b.interface = latest.interface AND b.timestamp = latest.max_ts
  `;
  
  const stmt = database.prepare(query);
  return stmt.all() as BandwidthRecord[];
}

// Get previous bandwidth record for a specific interface (for rate calculation)
export function getPreviousBandwidthRecord(interfaceName: string): BandwidthRecord | null {
  const database = getDatabase();
  
  const query = `
    SELECT id, datetime(timestamp) as timestamp, interface, rx_bytes, tx_bytes, rx_rate, tx_rate
    FROM bandwidth_history
    WHERE interface = ?
    ORDER BY timestamp DESC
    LIMIT 1
  `;
  
  const stmt = database.prepare(query);
  return stmt.get(interfaceName) as BandwidthRecord | null;
}

export function getLatestSDWan(): SDWanRecord[] {
  const database = getDatabase();
  
  const query = `
    SELECT s.id, datetime(s.timestamp) as timestamp, s.interface, s.latency, s.jitter, s.packet_loss, s.status
    FROM sdwan_history s
    INNER JOIN (
      SELECT interface, MAX(timestamp) as max_ts
      FROM sdwan_history
      GROUP BY interface
    ) latest ON s.interface = latest.interface AND s.timestamp = latest.max_ts
  `;
  
  const stmt = database.prepare(query);
  return stmt.all() as SDWanRecord[];
}

export function getLatestClientCount(): ClientCountRecord | null {
  const database = getDatabase();
  
  const query = `
    SELECT id, datetime(timestamp) as timestamp, wifi_clients, switch_clients
    FROM client_history
    ORDER BY timestamp DESC
    LIMIT 1
  `;
  
  const stmt = database.prepare(query);
  return stmt.get() as ClientCountRecord | null;
}

// Close database connection (for cleanup)
export function closeDatabase() {
  if (db) {
    db.close();
    db = null;
  }
}

