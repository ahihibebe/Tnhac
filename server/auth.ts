import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const ADMIN_FILE = path.resolve(DATA_DIR, 'admin.txt');

// Ephemeral in-memory signing secret fallback (never written to disk or .env.example)
const RUNTIME_SIGNING_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

interface AdminCredentials {
  username: string;
  password: string;
}

interface SessionPayload {
  sub: string;
  role: 'admin';
  iat: number;
  exp: number;
}

export function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function readAdminCredentials(): AdminCredentials {
  ensureDataDir();

  let fileUsername = 'admin';
  let filePassword = '';

  if (fs.existsSync(ADMIN_FILE)) {
    const raw = fs.readFileSync(ADMIN_FILE, 'utf8');
    const lines = raw.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx > 0) {
        const key = trimmed.slice(0, eqIdx).trim().toLowerCase();
        const val = trimmed.slice(eqIdx + 1).trim();
        if (key === 'username' && val) fileUsername = val;
        if (key === 'password' && val) filePassword = val;
      } else if (trimmed.includes(':')) {
        const colonIdx = trimmed.indexOf(':');
        const userPart = trimmed.slice(0, colonIdx).trim();
        const passPart = trimmed.slice(colonIdx + 1).trim();
        if (userPart && passPart) {
          fileUsername = userPart;
          filePassword = passPart;
        }
      }
    }
  }

  const envUsername = process.env.ADMIN_USERNAME?.trim();
  const envPassword = process.env.ADMIN_PASSWORD?.trim();

  return {
    username: envUsername || fileUsername || 'admin',
    password: envPassword || filePassword,
  };
}

export function updateAdminPasswordInTxt(newPassword: string): void {
  ensureDataDir();
  const current = readAdminCredentials();
  const content = `username=${current.username}\npassword=${newPassword}\n`;
  fs.writeFileSync(ADMIN_FILE, content, { encoding: 'utf8', mode: 0o600 });
}

function timingSafeMatch(input: string, expected: string): boolean {
  const hashA = crypto.createHash('sha256').update(input, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function verifyAdminCredentials(username: string, password: string): boolean {
  const creds = readAdminCredentials();
  if (!creds.password) {
    return false;
  }
  const userOk = timingSafeMatch(username.trim(), creds.username);
  const passOk = timingSafeMatch(password, creds.password);
  return userOk && passOk;
}

export function signAdminToken(username: string): { token: string; expiresAt: number } {
  const now = Date.now();
  const payload: SessionPayload = {
    sub: username,
    role: 'admin',
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', RUNTIME_SIGNING_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return {
    token: `${payloadB64}.${signature}`,
    expiresAt: payload.exp,
  };
}

export function verifyAdminToken(token: string): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [payloadB64, signatureB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', RUNTIME_SIGNING_SECRET)
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(signatureB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as SessionPayload;
    if (parsed.role !== 'admin' || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export interface AuthenticatedRequest extends Request {
  adminUser?: string;
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Yêu cầu đăng nhập quản trị viên.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifyAdminToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ.' });
    return;
  }

  req.adminUser = payload.sub;
  next();
}
