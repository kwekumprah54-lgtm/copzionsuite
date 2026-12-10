import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const DEFAULT_ADMIN_EMAIL = 'kwekumprah54@gmail.com';
const DEFAULT_ADMIN_NAME = 'System Administrator';
const DEFAULT_ASSEMBLY_ID = 'cop-zion-main';

// Session signing key: reads process.env.SESSION_SECRET with a cryptographically strong
// in-memory fallback (never hardcoded, never written to disk).
const SESSION_SIGNING_KEY: Buffer = process.env.SESSION_SECRET?.trim()
  ? crypto.createHash('sha256').update(process.env.SESSION_SECRET.trim()).digest()
  : crypto.randomBytes(32);

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

interface StoredAdminCredential {
  email: string;
  displayName: string;
  saltHex: string;
  hashHex: string;
  claimedAt: string;
}

interface SessionPayload {
  jti: string;
  uid: string;
  email: string;
  displayName: string;
  role: 'admin';
  assemblyId: string;
  exp: number;
}

// In-memory claimed first-run credential (used only when process.env.ADMIN_PASSWORD is unset).
let claimedAdmin: StoredAdminCredential | null = null;
const revokedSessionIds = new Set<string>();

// Simple per-IP rate limiting for auth endpoints
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_AUTH_ATTEMPTS = 25;
const authAttempts = new Map<string, { count: number; resetAt: number }>();

function getClientKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function checkRateLimit(req: Request, res: Response): boolean {
  const key = getClientKey(req);
  const now = Date.now();
  const entry = authAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    authAttempts.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  entry.count += 1;
  if (entry.count > MAX_AUTH_ATTEMPTS) {
    res.status(429).json({
      error: 'Too many authentication attempts. Please wait a few minutes and try again.',
    });
    return false;
  }
  return true;
}

function getEnvAdminEmail(): string {
  return (process.env.ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL).trim().toLowerCase();
}

function getEnvAdminPassword(): string {
  return (process.env.ADMIN_PASSWORD || '').trim();
}

function isEnvAdminConfigured(): boolean {
  return getEnvAdminPassword().length > 0;
}

function getActiveAdminEmail(): string {
  if (isEnvAdminConfigured()) return getEnvAdminEmail();
  if (claimedAdmin) return claimedAdmin.email;
  return getEnvAdminEmail();
}

function getActiveAdminName(): string {
  if (!isEnvAdminConfigured() && claimedAdmin?.displayName) {
    return claimedAdmin.displayName;
  }
  return DEFAULT_ADMIN_NAME;
}

function getAdminAuthMode(): 'env' | 'claimed' | 'unclaimed' {
  if (isEnvAdminConfigured()) return 'env';
  if (claimedAdmin) return 'claimed';
  return 'unclaimed';
}

function hashPasswordScrypt(password: string, saltHex?: string): Promise<{ saltHex: string; hashHex: string }> {
  const salt = saltHex ? Buffer.from(saltHex, 'hex') : crypto.randomBytes(16);
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve({
        saltHex: salt.toString('hex'),
        hashHex: derivedKey.toString('hex'),
      });
    });
  });
}

function constantTimeCompareStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

async function verifyAdminPassword(password: string): Promise<boolean> {
  if (isEnvAdminConfigured()) {
    return constantTimeCompareStrings(password, getEnvAdminPassword());
  }
  if (!claimedAdmin) return false;
  const { hashHex } = await hashPasswordScrypt(password, claimedAdmin.saltHex);
  const expected = Buffer.from(claimedAdmin.hashHex, 'hex');
  const actual = Buffer.from(hashHex, 'hex');
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function signSessionToken(payload: SessionPayload): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(body)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (
      !parsed ||
      typeof parsed.jti !== 'string' ||
      typeof parsed.uid !== 'string' ||
      typeof parsed.email !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.role !== 'admin'
    ) {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    if (revokedSessionIds.has(parsed.jti)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

function buildAdminProfileResponse(email: string, displayName: string) {
  const now = new Date().toISOString();
  const uid = `admin_${crypto.createHash('sha256').update(email.toLowerCase()).digest('hex').slice(0, 20)}`;
  return {
    id: uid,
    uid,
    email,
    displayName,
    position: 'System Administrator',
    role: 'admin' as const,
    active: true,
    assemblyId: DEFAULT_ASSEMBLY_ID,
    officerTitle: 'System Administrator',
    createdAt: claimedAdmin?.claimedAt || now,
    updatedAt: now,
    lastLoginAt: now,
  };
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  // ------------------------------------------------------------------
  // Server-Verified Administrator Authentication API
  // ------------------------------------------------------------------

  app.get('/api/admin-auth/status', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      mode: getAdminAuthMode(),
      adminEmail: getActiveAdminEmail(),
      adminName: getActiveAdminName(),
    });
  });

  // One-time atomic first-run Administrator credential claim route.
  // Locked permanently once claimed OR whenever process.env.ADMIN_PASSWORD is set.
  app.post('/api/admin-auth/setup', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!checkRateLimit(req, res)) return;

    if (isEnvAdminConfigured() || claimedAdmin !== null) {
      res.status(409).json({
        error: 'Administrator credentials are already configured. Please sign in instead.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | null;
    const rawEmail = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : getEnvAdminEmail();
    const rawName = typeof body?.displayName === 'string' ? body.displayName.trim() : DEFAULT_ADMIN_NAME;
    const rawPassword = typeof body?.password === 'string' ? body.password : '';

    if (!isValidEmail(rawEmail)) {
      res.status(400).json({ error: 'Please provide a valid administrator email address.' });
      return;
    }
    if (rawPassword.length < 8 || rawPassword.length > 128) {
      res.status(400).json({ error: 'Administrator password must be between 8 and 128 characters.' });
      return;
    }

    try {
      const { saltHex, hashHex } = await hashPasswordScrypt(rawPassword);

      // Re-check atomically after async scrypt in case a concurrent setup completed first
      if (isEnvAdminConfigured() || claimedAdmin !== null) {
        res.status(409).json({
          error: 'Administrator credentials have already been claimed. Please sign in instead.',
        });
        return;
      }

      const displayName = rawName.length >= 2 ? rawName.slice(0, 120) : DEFAULT_ADMIN_NAME;
      claimedAdmin = {
        email: rawEmail,
        displayName,
        saltHex,
        hashHex,
        claimedAt: new Date().toISOString(),
      };

      const profile = buildAdminProfileResponse(claimedAdmin.email, claimedAdmin.displayName);
      const token = signSessionToken({
        jti: crypto.randomUUID(),
        uid: profile.uid,
        email: profile.email,
        displayName: profile.displayName,
        role: 'admin',
        assemblyId: DEFAULT_ASSEMBLY_ID,
        exp: Date.now() + SESSION_TTL_MS,
      });

      res.status(201).json({
        token,
        profile,
        mode: 'claimed',
      });
    } catch {
      res.status(500).json({ error: 'Unable to initialize administrator credentials.' });
    }
  });

  app.post('/api/admin-auth/login', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!checkRateLimit(req, res)) return;

    const mode = getAdminAuthMode();
    if (mode === 'unclaimed') {
      res.status(409).json({
        error: 'Administrator credentials have not been set up yet. Complete first-run setup first.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | null;
    const rawEmail = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const rawPassword = typeof body?.password === 'string' ? body.password : '';

    if (!rawEmail || !rawPassword) {
      res.status(400).json({ error: 'Please enter both your administrator email and password.' });
      return;
    }

    try {
      const expectedEmail = getActiveAdminEmail();
      const emailMatches = constantTimeCompareStrings(rawEmail, expectedEmail);
      const passwordMatches = await verifyAdminPassword(rawPassword);

      if (!emailMatches || !passwordMatches) {
        res.status(401).json({ error: 'Invalid administrator email or password.' });
        return;
      }

      const profile = buildAdminProfileResponse(expectedEmail, getActiveAdminName());
      const token = signSessionToken({
        jti: crypto.randomUUID(),
        uid: profile.uid,
        email: profile.email,
        displayName: profile.displayName,
        role: 'admin',
        assemblyId: DEFAULT_ASSEMBLY_ID,
        exp: Date.now() + SESSION_TTL_MS,
      });

      res.json({
        token,
        profile,
        mode,
      });
    } catch {
      res.status(500).json({ error: 'Authentication verification failed.' });
    }
  });

  app.get('/api/admin-auth/session', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Missing authentication token.' });
      return;
    }

    const session = verifySessionToken(token);
    if (!session) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }

    const profile = buildAdminProfileResponse(session.email, session.displayName);
    res.json({
      profile,
      mode: getAdminAuthMode(),
    });
  });

  app.post('/api/admin-auth/change-password', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!checkRateLimit(req, res)) return;

    const token = extractBearerToken(req);
    const session = token ? verifySessionToken(token) : null;
    if (!session) {
      res.status(401).json({ error: 'Active Administrator session required.' });
      return;
    }

    if (isEnvAdminConfigured()) {
      res.status(409).json({
        error:
          'Administrator password is managed by the ADMIN_PASSWORD environment secret. Update ADMIN_PASSWORD in Settings -> Secrets to change it.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | null;
    const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';

    if (!currentPassword) {
      res.status(400).json({ error: 'Current Administrator password is required.' });
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'New Administrator password must be between 8 and 128 characters.' });
      return;
    }

    const validCurrent = await verifyAdminPassword(currentPassword);
    if (!validCurrent) {
      res.status(401).json({ error: 'Current Administrator password is incorrect.' });
      return;
    }

    const { saltHex, hashHex } = await hashPasswordScrypt(newPassword);
    claimedAdmin = {
      email: session.email,
      displayName: session.displayName,
      saltHex,
      hashHex,
      claimedAt: claimedAdmin?.claimedAt || new Date().toISOString(),
    };

    res.json({ outcome: 'updated' });
  });

  app.post('/api/admin-auth/logout', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const token = extractBearerToken(req);
    if (token) {
      const session = verifySessionToken(token);
      if (session) {
        revokedSessionIds.add(session.jti);
      }
    }
    res.json({ ok: true });
  });

  // ------------------------------------------------------------------
  // Frontend Serving: Vite Middleware (Dev) / Built dist (Prod)
  // ------------------------------------------------------------------
  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        maxAge: '365d',
        immutable: true,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Application build not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`COP Zion Ass. Management Suite running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
