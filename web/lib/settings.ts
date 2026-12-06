import Database from 'better-sqlite3';
import path from 'path';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { getInstallSecrets } from './secrets';

// Database file path
const DB_PATH = process.env.DATABASE_PATH || path.join(process.cwd(), 'data', 'fortigate.db');

// Settings written before per-install secrets were encrypted with this key and a static salt
const LEGACY_ENCRYPTION_SECRET = process.env.ENCRYPTION_SECRET || 'fortigate-dashboard-default-key-change-me';
const LEGACY_ENCRYPTION_SALT = 'salt';
const ENCRYPTION_VERSION_KEY = '_encryptionKeyVersion';
const CURRENT_ENCRYPTION_VERSION = '2';

// Singleton database instance
let db: Database.Database | null = null;

function getDatabase(): Database.Database {
  if (!db) {
    const dir = path.dirname(DB_PATH);
    const fs = require('fs');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    initializeSettingsSchema();
    migrateEncryptionKey();
  }
  return db;
}

function initializeSettingsSchema() {
  const database = db!;

  // Settings table for app configuration
  database.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT,
      encrypted INTEGER DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Users table for authentication
  database.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT DEFAULT 'admin',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      last_login DATETIME
    )
  `);

  // Sessions table for JWT tracking (optional, for invalidation)
  database.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id INTEGER,
      expires_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);
}

// Encryption utilities
let encryptionKey: Buffer | null = null;

function getEncryptionKey(): Buffer {
  if (!encryptionKey) {
    const { encryptionSecret, encryptionSalt } = getInstallSecrets();
    encryptionKey = crypto.scryptSync(encryptionSecret, encryptionSalt, 32);
  }
  return encryptionKey;
}

function encrypt(text: string, key: Buffer = getEncryptionKey()): string {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return iv.toString('hex') + ':' + encrypted;
}

function decrypt(encryptedText: string, key: Buffer = getEncryptionKey()): string {
  const [ivHex, encrypted] = encryptedText.split(':');
  const iv = Buffer.from(ivHex, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
  let decrypted = decipher.update(encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

/**
 * One-time migration of encrypted settings from the legacy key (shared default
 * secret + static salt) to the per-install key.
 */
function migrateEncryptionKey() {
  const database = db!;
  const version = database
    .prepare('SELECT value FROM settings WHERE key = ?')
    .get(ENCRYPTION_VERSION_KEY) as { value: string } | undefined;
  if (version?.value === CURRENT_ENCRYPTION_VERSION) return;

  const legacyKey = crypto.scryptSync(LEGACY_ENCRYPTION_SECRET, LEGACY_ENCRYPTION_SALT, 32);
  const rows = database
    .prepare('SELECT key, value FROM settings WHERE encrypted = 1 AND value IS NOT NULL AND value != ?')
    .all('') as { key: string; value: string }[];
  const update = database.prepare('UPDATE settings SET value = ? WHERE key = ?');
  const markMigrated = database.prepare(`
    INSERT INTO settings (key, value, encrypted, updated_at)
    VALUES (?, ?, 0, CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
  `);

  database.transaction(() => {
    for (const row of rows) {
      try {
        update.run(encrypt(decrypt(row.value, legacyKey)), row.key);
      } catch {
        console.warn(`Settings: could not decrypt "${row.key}" with the legacy key; re-enter it in Settings`);
      }
    }
    markMigrated.run(ENCRYPTION_VERSION_KEY, CURRENT_ENCRYPTION_VERSION);
  })();

  if (rows.length > 0) {
    console.log(`Settings: re-encrypted ${rows.length} value(s) with the per-install key`);
  }
}

// Voice provider type
export type VoiceProviderSetting = 'gemini' | 'grok' | 'openai';

// Settings types
export interface AppSettings {
  fortigateHost: string;
  fortigateApiKey: string;
  geminiApiKey: string;
  grokApiKey: string;
  openaiApiKey: string;
  voiceProvider: VoiceProviderSetting;
  voiceVoice: string;
  enableVoiceAgent: boolean;
  enableAuth: boolean;
  enableHttps: boolean;
  setupComplete: boolean;
}

// Default settings
const DEFAULT_SETTINGS: AppSettings = {
  fortigateHost: '',
  fortigateApiKey: '',
  geminiApiKey: '',
  grokApiKey: '',
  openaiApiKey: '',
  voiceProvider: 'gemini',
  voiceVoice: '',
  enableVoiceAgent: true,
  enableAuth: true,
  enableHttps: false,
  setupComplete: false,
};

// Sensitive keys that should be encrypted
const SENSITIVE_KEYS = ['fortigateApiKey', 'geminiApiKey', 'grokApiKey', 'openaiApiKey'];

// Get a single setting
export function getSetting(key: string): string | null {
  const database = getDatabase();
  const stmt = database.prepare('SELECT value, encrypted FROM settings WHERE key = ?');
  const row = stmt.get(key) as { value: string; encrypted: number } | undefined;
  
  if (!row) return null;
  
  if (row.encrypted && row.value) {
    try {
      return decrypt(row.value);
    } catch {
      return null;
    }
  }
  
  return row.value;
}

// Set a single setting
export function setSetting(key: string, value: string, isEncrypted = false): void {
  const database = getDatabase();
  const finalValue = isEncrypted ? encrypt(value) : value;
  
  const stmt = database.prepare(`
    INSERT INTO settings (key, value, encrypted, updated_at)
    VALUES (?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      encrypted = excluded.encrypted,
      updated_at = CURRENT_TIMESTAMP
  `);
  
  stmt.run(key, finalValue, isEncrypted ? 1 : 0);
}

// Get all settings
export function getAllSettings(): AppSettings {
  const settings: AppSettings = { ...DEFAULT_SETTINGS };
  
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof AppSettings)[]) {
    const value = getSetting(key);
    if (value !== null) {
      if (typeof DEFAULT_SETTINGS[key] === 'boolean') {
        (settings[key] as boolean) = value === 'true';
      } else {
        (settings[key] as string) = value;
      }
    }
  }
  
  return settings;
}

// Save all settings
export function saveSettings(settings: Partial<AppSettings>): void {
  for (const [key, value] of Object.entries(settings)) {
    if (value !== undefined) {
      const isEncrypted = SENSITIVE_KEYS.includes(key);
      setSetting(key, String(value), isEncrypted);
    }
  }
}

// Check if setup is complete
export function isSetupComplete(): boolean {
  const value = getSetting('setupComplete');
  return value === 'true';
}

// Check if any admin user exists
export function hasAdminUser(): boolean {
  const database = getDatabase();
  const stmt = database.prepare('SELECT COUNT(*) as count FROM users WHERE role = ?');
  const row = stmt.get('admin') as { count: number };
  return row.count > 0;
}

// User management
export interface User {
  id: number;
  username: string;
  role: string;
  createdAt: string;
  lastLogin: string | null;
}

export function createUser(username: string, password: string, role = 'admin'): User | null {
  const database = getDatabase();
  const passwordHash = bcrypt.hashSync(password, 10);
  
  try {
    const stmt = database.prepare(`
      INSERT INTO users (username, password_hash, role)
      VALUES (?, ?, ?)
    `);
    const result = stmt.run(username, passwordHash, role);
    
    return {
      id: result.lastInsertRowid as number,
      username,
      role,
      createdAt: new Date().toISOString(),
      lastLogin: null,
    };
  } catch (error) {
    // Username already exists
    return null;
  }
}

export function verifyUser(username: string, password: string): User | null {
  const database = getDatabase();
  const stmt = database.prepare(`
    SELECT id, username, password_hash, role, created_at, last_login
    FROM users WHERE username = ?
  `);
  const row = stmt.get(username) as {
    id: number;
    username: string;
    password_hash: string;
    role: string;
    created_at: string;
    last_login: string | null;
  } | undefined;
  
  if (!row) return null;
  
  if (!bcrypt.compareSync(password, row.password_hash)) {
    return null;
  }
  
  // Update last login
  const updateStmt = database.prepare('UPDATE users SET last_login = CURRENT_TIMESTAMP WHERE id = ?');
  updateStmt.run(row.id);
  
  return {
    id: row.id,
    username: row.username,
    role: row.role,
    createdAt: row.created_at,
    lastLogin: row.last_login,
  };
}

export function getUserById(id: number): User | null {
  const database = getDatabase();
  const stmt = database.prepare(`
    SELECT id, username, role, created_at, last_login
    FROM users WHERE id = ?
  `);
  const row = stmt.get(id) as {
    id: number;
    username: string;
    role: string;
    created_at: string;
    last_login: string | null;
  } | undefined;
  
  if (!row) return null;
  
  return {
    id: row.id,
    username: row.username,
    role: row.role,
    createdAt: row.created_at,
    lastLogin: row.last_login,
  };
}

export function updateUserPassword(id: number, newPassword: string): boolean {
  const database = getDatabase();
  const passwordHash = bcrypt.hashSync(newPassword, 10);
  
  const stmt = database.prepare('UPDATE users SET password_hash = ? WHERE id = ?');
  const result = stmt.run(passwordHash, id);
  
  return result.changes > 0;
}

export function deleteUser(id: number): boolean {
  const database = getDatabase();
  const stmt = database.prepare('DELETE FROM users WHERE id = ?');
  const result = stmt.run(id);
  return result.changes > 0;
}

export function getAllUsers(): User[] {
  const database = getDatabase();
  const stmt = database.prepare(`
    SELECT id, username, role, created_at, last_login
    FROM users ORDER BY created_at DESC
  `);
  const rows = stmt.all() as {
    id: number;
    username: string;
    role: string;
    created_at: string;
    last_login: string | null;
  }[];
  
  return rows.map(row => ({
    id: row.id,
    username: row.username,
    role: row.role,
    createdAt: row.created_at,
    lastLogin: row.last_login,
  }));
}

