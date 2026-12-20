import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const DEV_AUTH_FILE = path.resolve(process.cwd(), 'server', 'dev-auth.json');
const SESSION_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours
const MIN_PASSCODE_LEN = 6;

interface StoredDevHash {
  salt: string;
  hash: string;
  claimedAt: number;
}

const activeSessions = new Map<string, number>(); // token -> expiresAt
let cachedHash: StoredDevHash | null | undefined;

function getEnvPasscode(): string {
  return (process.env.DEV_PIN || '').trim();
}

function loadClaimedHash(): StoredDevHash | null {
  if (cachedHash !== undefined) return cachedHash;
  try {
    if (fs.existsSync(DEV_AUTH_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DEV_AUTH_FILE, 'utf8')) as Partial<StoredDevHash>;
      if (typeof parsed.salt === 'string' && typeof parsed.hash === 'string') {
        cachedHash = {
          salt: parsed.salt,
          hash: parsed.hash,
          claimedAt: typeof parsed.claimedAt === 'number' ? parsed.claimedAt : Date.now(),
        };
        return cachedHash;
      }
    }
  } catch {
    // Ignore unreadable fallback file
  }
  cachedHash = null;
  return null;
}

function saveClaimedHash(record: StoredDevHash): void {
  cachedHash = record;
  try {
    fs.mkdirSync(path.dirname(DEV_AUTH_FILE), { recursive: true });
    fs.writeFileSync(DEV_AUTH_FILE, JSON.stringify(record, null, 2), { encoding: 'utf8', mode: 0o600 });
  } catch {
    // Keep hashed credential in memory if filesystem is read-only
  }
}

function constantTimeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function hashPasscode(passcode: string, saltHex: string): string {
  return crypto.scryptSync(passcode, saltHex, 64).toString('hex');
}

function issueDevSessionToken(): string {
  const now = Date.now();
  for (const [tok, exp] of activeSessions) {
    if (exp <= now) activeSessions.delete(tok);
  }
  const token = crypto.randomBytes(32).toString('hex');
  activeSessions.set(token, now + SESSION_TTL_MS);
  return token;
}

export function getDevAuthStatus(): { configured: boolean; source: 'env' | 'claimed' | 'unclaimed' } {
  if (getEnvPasscode().length > 0) {
    return { configured: true, source: 'env' };
  }
  if (loadClaimedHash()) {
    return { configured: true, source: 'claimed' };
  }
  return { configured: false, source: 'unclaimed' };
}

export function claimFirstRunDevPasscode(passcode: string): { ok: true; token: string } | { ok: false; error: string } {
  const clean = passcode.trim();
  if (clean.length < MIN_PASSCODE_LEN || clean.length > 64) {
    return { ok: false, error: `Passcode must be ${MIN_PASSCODE_LEN}–64 characters.` };
  }
  if (getEnvPasscode().length > 0 || loadClaimedHash() !== null) {
    return { ok: false, error: 'Developer passcode is already configured.' };
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPasscode(clean, salt);
  saveClaimedHash({ salt, hash, claimedAt: Date.now() });
  return { ok: true, token: issueDevSessionToken() };
}

export function verifyDevPasscode(passcode: string): { ok: true; token: string } | { ok: false; error: string } {
  const clean = passcode.trim();
  if (!clean) {
    return { ok: false, error: 'Passcode is required.' };
  }
  const envPin = getEnvPasscode();
  if (envPin.length > 0) {
    // Configured process.env.DEV_PIN always overrides any claimed fallback
    if (constantTimeMatch(clean, envPin)) {
      return { ok: true, token: issueDevSessionToken() };
    }
    return { ok: false, error: 'Invalid developer passcode.' };
  }
  const claimed = loadClaimedHash();
  if (!claimed) {
    return { ok: false, error: 'Developer passcode has not been set up yet.' };
  }
  const candidateHash = hashPasscode(clean, claimed.salt);
  if (constantTimeMatch(candidateHash, claimed.hash)) {
    return { ok: true, token: issueDevSessionToken() };
  }
  return { ok: false, error: 'Invalid developer passcode.' };
}

export function isValidDevToken(token: unknown): boolean {
  if (typeof token !== 'string' || token.length < 32) return false;
  const exp = activeSessions.get(token);
  if (!exp) return false;
  if (Date.now() > exp) {
    activeSessions.delete(token);
    return false;
  }
  return true;
}

export function revokeDevToken(token: unknown): void {
  if (typeof token === 'string') {
    activeSessions.delete(token);
  }
}
