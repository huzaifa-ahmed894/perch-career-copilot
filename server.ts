import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRemoteJWKSet, jwtVerify } from 'jose';

const ROOT_DIR = import.meta.dirname;
const PORT = 3000;
const isProduction = process.env.NODE_ENV === 'production';

interface FirebaseAppletConfig {
  projectId: string;
  authDomain: string;
}

function loadFirebaseConfig(): FirebaseAppletConfig {
  const configPath = path.resolve(ROOT_DIR, 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf8');
  const parsed = JSON.parse(raw) as Partial<FirebaseAppletConfig>;
  if (!parsed.projectId || !parsed.authDomain) {
    throw new Error('Missing Firebase projectId or authDomain in configuration.');
  }
  return {
    projectId: parsed.projectId,
    authDomain: parsed.authDomain,
  };
}

const firebaseConfig = loadFirebaseConfig();
const FIREBASE_ISSUER = `https://securetoken.google.com/${firebaseConfig.projectId}`;
const FIREBASE_JWKS = createRemoteJWKSet(
  new URL(
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
  ),
);

function extractInlineScriptHashes(html: string): string[] {
  const hashes: string[] = [];
  const scriptRegex = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(html)) !== null) {
    const content = match[1];
    if (content && content.trim().length > 0) {
      const digest = crypto.createHash('sha256').update(content, 'utf8').digest('base64');
      hashes.push(`'sha256-${digest}'`);
    }
  }
  return hashes;
}

function buildCspHeader(scriptHashes: string[]): string {
  const scriptSources = ["'self'", ...scriptHashes, 'https://apis.google.com'].join(' ');
  const connectSources = isProduction
    ? "'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com https://*.googleapis.com wss://*.googleapis.com wss:"
    : "'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com https://*.googleapis.com wss://*.googleapis.com wss: ws:";

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSources}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: https://lh3.googleusercontent.com",
    `connect-src ${connectSources}`,
    `frame-src https://${firebaseConfig.authDomain} https://accounts.google.com`,
    "object-src 'none'",
    "base-uri 'self'",
  ];

  if (isProduction) {
    directives.push("frame-ancestors 'none'");
  }

  return directives.join('; ');
}

// Simple per-IP in-memory rate limiter for /api routes (60 requests per minute)
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 60;
const rateLimitStore = new Map<string, { count: number; resetAt: number }>();

function apiRateLimiter(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
): void {
  const now = Date.now();
  const key = req.ip || 'unknown';

  if (rateLimitStore.size > 1000) {
    for (const [entryKey, entry] of rateLimitStore.entries()) {
      if (entry.resetAt <= now) {
        rateLimitStore.delete(entryKey);
      }
    }
  }

  const current = rateLimitStore.get(key);
  if (!current || current.resetAt <= now) {
    rateLimitStore.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    next();
    return;
  }

  if (current.count >= RATE_LIMIT_MAX_REQUESTS) {
    res.status(429).json({ error: 'Too many requests. Please try again later.' });
    return;
  }

  current.count += 1;
  next();
}

async function requireUser(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (token.length < 20 || token.length > 4096) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  try {
    const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: FIREBASE_ISSUER,
      audience: firebaseConfig.projectId,
    });

    if (
      typeof payload.sub !== 'string' ||
      payload.sub.length === 0 ||
      payload.email_verified !== true
    ) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    res.locals.userUid = payload.sub;
    next();
  } catch {
    res.status(401).json({ error: 'Authentication required.' });
  }
}

async function startServer() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16kb' }));
  app.use(express.urlencoded({ extended: false, limit: '16kb' }));

  const entryHtmlPath = isProduction
    ? path.resolve(ROOT_DIR, 'dist', 'index.html')
    : path.resolve(ROOT_DIR, 'index.html');
  const baseScriptHashes = fs.existsSync(entryHtmlPath)
    ? extractInlineScriptHashes(fs.readFileSync(entryHtmlPath, 'utf8'))
    : [];
  const defaultCsp = buildCspHeader(baseScriptHashes);

  app.use((_req, res, next) => {
    res.setHeader('Content-Security-Policy', defaultCsp);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
    if (isProduction) {
      res.setHeader('X-Frame-Options', 'DENY');
    }
    next();
  });

  app.use('/api', apiRateLimiter);

  // Public health check
  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  // Protected user session check
  app.get('/api/me', requireUser, (_req, res) => {
    res.status(200).json({ ok: true });
  });

  // Reject unknown API routes with a generic error (never leak stack traces or PII)
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Requested endpoint is not available.' });
  });

  if (!isProduction) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.use(vite.middlewares);

    app.get('*', async (req, res, next) => {
      try {
        const template = fs.readFileSync(path.resolve(ROOT_DIR, 'index.html'), 'utf8');
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        const hashes = extractInlineScriptHashes(html);
        res.setHeader('Content-Security-Policy', buildCspHeader(hashes));
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distPath = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distPath, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Application build not found.');
      }
    });
  }

  // Generic server error handler
  app.use(
    (
      _err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      res.status(500).json({ error: 'An unexpected error occurred.' });
    },
  );

  app.listen(PORT, '0.0.0.0', () => {
    console.info(`Perch server listening on port ${PORT}`);
  });
}

startServer().catch(() => {
  console.error('Failed to start Perch server.');
  process.exit(1);
});
