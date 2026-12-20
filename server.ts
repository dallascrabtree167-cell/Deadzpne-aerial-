import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import {
  claimFirstRunDevPasscode,
  getDevAuthStatus,
  revokeDevToken,
  verifyDevPasscode,
} from './server/devAuth.ts';
import { RoomManager } from './server/gameEngine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const distDir = path.resolve(__dirname, 'dist');
const distIndexPath = path.join(distDir, 'index.html');
const useStaticDist = process.env.NODE_ENV !== 'development' && fs.existsSync(distIndexPath);

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  // Baseline privacy & security headers (compatible with embedded preview frames)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Simple sliding-window rate limiter for developer passcode verification/claim
  const devAuthAttempts = new Map<string, number[]>();
  const isDevAuthRateLimited = (ip: string): boolean => {
    const now = Date.now();
    const windowMs = 60_000;
    const recent = (devAuthAttempts.get(ip) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= 10) {
      devAuthAttempts.set(ip, recent);
      return true;
    }
    recent.push(now);
    devAuthAttempts.set(ip, recent);
    return false;
  };

  const server = http.createServer(app);
  const roomManager = new RoomManager();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: roomManager.listRooms().length });
  });

  // Google Play Trusted Web Activity (TWA) Digital Asset Links verification
  app.get('/.well-known/assetlinks.json', (_req, res) => {
    const packageName = (process.env.ANDROID_PACKAGE_NAME || 'com.deadzonesurvival.app').trim();
    const fingerprints = (process.env.ANDROID_SHA256_FINGERPRINTS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    res.type('application/json').json(
      fingerprints.length > 0
        ? [
            {
              relation: ['delegate_permission/common.handle_all_urls'],
              target: {
                namespace: 'android_app',
                package_name: packageName,
                sha256_cert_fingerprints: fingerprints,
              },
            },
          ]
        : []
    );
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: roomManager.listRooms() });
  });

  app.get('/api/leaderboard', (_req, res) => {
    res.json({
      byKills: roomManager.leaderboard.getTopByKills(25),
      byRounds: roomManager.leaderboard.getTopByRounds(25),
      byRank: roomManager.leaderboard.getTopByRank(100),
    });
  });

  app.get('/api/dev/status', (_req, res) => {
    res.json(getDevAuthStatus());
  });

  app.post('/api/dev/claim', (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (isDevAuthRateLimited(ip)) {
      res.status(429).json({ ok: false, error: 'Too many attempts. Please wait a minute.' });
      return;
    }
    const passcode = typeof req.body?.pin === 'string' ? req.body.pin : '';
    const result = claimFirstRunDevPasscode(passcode);
    if (result.ok) {
      res.json({ ok: true, token: result.token });
    } else {
      res.status(400).json({ ok: false, error: result.error });
    }
  });

  app.post('/api/dev/verify', (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (isDevAuthRateLimited(ip)) {
      res.status(429).json({ ok: false, error: 'Too many attempts. Please wait a minute.' });
      return;
    }
    const passcode = typeof req.body?.pin === 'string' ? req.body.pin : '';
    const result = verifyDevPasscode(passcode);
    if (result.ok) {
      res.json({ ok: true, token: result.token });
    } else {
      res.status(403).json({ ok: false, error: result.error });
    }
  });

  app.post('/api/dev/logout', (req, res) => {
    const authHeader = req.headers.authorization;
    const bearer =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
    revokeDevToken(bearer);
    res.json({ ok: true });
  });

  const wss = new WebSocketServer({ server, path: '/ws' });
  wss.on('connection', (socket) => {
    roomManager.handleConnection(socket);
  });

  // Block direct HTTP access to server-only code, environment files, or local auth state
  app.use((req, res, next) => {
    let decodedPath = req.path;
    try {
      decodedPath = decodeURIComponent(req.path);
    } catch {
      return res.status(400).end();
    }
    const normalized = decodedPath.replace(/\\/g, '/').toLowerCase();
    if (
      /^\/server(\/|$|\.)/.test(normalized) ||
      normalized.includes('/server/') ||
      normalized.includes('/.env') ||
      normalized.includes('/.git') ||
      normalized.includes('dev-auth.json') ||
      normalized.includes('firebase-applet-config.json')
    ) {
      return res.status(404).end();
    }
    return next();
  });

  if (!useStaticDist) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(distIndexPath);
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Dead Zone Survival server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
