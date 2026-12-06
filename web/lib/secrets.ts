import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.dirname(
  process.env.DATABASE_PATH || path.join(process.cwd(), 'data', 'fortigate.db')
);
const SECRETS_PATH = path.join(DATA_DIR, 'secrets.json');

interface InstallSecrets {
  jwtSecret: string;
  encryptionSecret: string;
  encryptionSalt: string;
}

let cached: InstallSecrets | null = null;

function randomSecret(): string {
  return crypto.randomBytes(32).toString('hex');
}

function readStored(): Partial<InstallSecrets> {
  try {
    return JSON.parse(fs.readFileSync(SECRETS_PATH, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    // A corrupt file must not be silently replaced: that would invalidate every
    // encrypted setting and session.
    throw new Error(`Unable to read ${SECRETS_PATH}: ${(error as Error).message}`);
  }
}

/**
 * Per-install secrets. JWT_SECRET and ENCRYPTION_SECRET env vars take precedence;
 * otherwise random values are generated once and persisted in data/secrets.json.
 * The encryption salt is always per-install.
 */
export function getInstallSecrets(): InstallSecrets {
  if (cached) return cached;

  const stored = readStored();
  const generated: InstallSecrets = {
    jwtSecret: stored.jwtSecret || randomSecret(),
    encryptionSecret: stored.encryptionSecret || randomSecret(),
    encryptionSalt: stored.encryptionSalt || randomSecret(),
  };

  if (
    generated.jwtSecret !== stored.jwtSecret ||
    generated.encryptionSecret !== stored.encryptionSecret ||
    generated.encryptionSalt !== stored.encryptionSalt
  ) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SECRETS_PATH, JSON.stringify(generated, null, 2), { mode: 0o600 });
  }

  cached = {
    jwtSecret: process.env.JWT_SECRET || generated.jwtSecret,
    encryptionSecret: process.env.ENCRYPTION_SECRET || generated.encryptionSecret,
    encryptionSalt: generated.encryptionSalt,
  };
  return cached;
}
