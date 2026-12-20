import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import { DEV_PIN, RoomManager } from './server/gameEngine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const distIndexExists = fs.existsSync(path.resolve(__dirname, 'dist', 'index.html'));
const isProd =
  process.env.NODE_ENV === 'production' ||
  (Boolean(process.env.K_SERVICE) && distIndexExists);

async function startServer() {
  const app = express();
  app.use(express.json());
  const server = http.createServer(app);
  const roomManager = new RoomManager();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: roomManager.listRooms().length });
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

  app.post('/api/dev/verify', (req, res) => {
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (pin && pin === DEV_PIN) {
      res.json({ ok: true });
    } else {
      res.status(403).json({ ok: false, error: 'Invalid developer passcode' });
    }
  });

  const wss = new WebSocketServer({ server, path: '/ws' });
  wss.on('connection', (socket) => {
    roomManager.handleConnection(socket);
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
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
