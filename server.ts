import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { WebSocket, WebSocketServer } from 'ws';
import {
  type PublicUser,
  computeFullScorecard,
  computeScoreboard,
  isPredictionBucket,
} from './src/shared/cricket.ts';
import { KrikbuzzStore } from './server/store.ts';
import { askMatchAI, generateInningsSummaryAI, moderateChatMessage } from './server/ai.ts';
import { MatchSimulator } from './server/simulator.ts';

interface AuthRequest extends Request {
  user?: PublicUser;
}

export interface KrikbuzzServerOptions {
  dataFilePath?: string;
  autoStartSimulator?: boolean;
  simulatorIntervalMs?: number;
  disableVite?: boolean;
}

export function createKrikbuzzServer(options: KrikbuzzServerOptions = {}) {
  const app = express();
  const server = http.createServer(app);
  const store = new KrikbuzzStore(options.dataFilePath);

  // Track WebSocket rooms by matchId
  const clientsByMatch = new Map<string, Set<WebSocket>>();

  const broadcastToMatch = (matchId: string, payload: unknown) => {
    const sockets = clientsByMatch.get(matchId);
    if (!sockets || sockets.size === 0) return;
    const raw = JSON.stringify(payload);
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(raw);
      }
    }
  };

  const simulator = new MatchSimulator({
    store,
    onBall: (ball) => {
      // Broadcast ball immediately (<10ms)
      broadcastToMatch(ball.matchId, ball);
      // Broadcast refreshed leaderboard if any predictions scored on this ball
      const leaderboard = store.getLeaderboard(ball.matchId);
      broadcastToMatch(ball.matchId, {
        type: 'leaderboard',
        matchId: ball.matchId,
        leaderboard,
      });
    },
    onCommentaryUpdate: (matchId, seq, commentary) => {
      broadcastToMatch(matchId, {
        type: 'commentary',
        matchId,
        seq,
        commentary,
        commentarySource: 'ai',
      });
    },
  });

  // WebSocket Server on /ws?matchId=<id>&since=<seq>
  // Use noServer mode so ws never aborts unrelated HTTP upgrade requests (e.g. Vite client).
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    try {
      const host = req.headers.host || 'localhost';
      const url = new URL(req.url || '/', `http://${host}`);
      if (url.pathname === '/ws') {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
      }
      // Leave other upgrade paths unhandled so Vite middleware (if enabled) can manage them.
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws, req) => {
    try {
      const host = req.headers.host || 'localhost';
      const url = new URL(req.url || '/ws', `http://${host}`);
      const matchId = (url.searchParams.get('matchId') || 'demo').trim();
      const sinceParam = url.searchParams.get('since');
      const sinceSeq = sinceParam !== null ? Number.parseInt(sinceParam, 10) : 0;

      if (!store.getMatch(matchId)) {
        ws.send(JSON.stringify({ type: 'error', message: `Match "${matchId}" not found` }));
        ws.close(1008, 'Match not found');
        return;
      }

      // Send missed balls in exact ascending seq order BEFORE adding to live room
      // so there is never an out-of-order or duplicated live ball.
      const missedBalls = store.getBallsSince(matchId, Number.isFinite(sinceSeq) ? sinceSeq : 0);
      for (const ball of missedBalls) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(ball));
        }
      }

      // Register for subsequent live updates
      let room = clientsByMatch.get(matchId);
      if (!room) {
        room = new Set<WebSocket>();
        clientsByMatch.set(matchId, room);
      }
      room.add(ws);

      // Keepalive metadata ping
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'connected',
            matchId,
            replayed: missedBalls.length,
            latestSeq: store.getNextSeq(matchId) - 1,
          }),
        );
      }

      ws.on('close', () => {
        clientsByMatch.get(matchId)?.delete(ws);
      });

      ws.on('error', () => {
        clientsByMatch.get(matchId)?.delete(ws);
      });
    } catch {
      ws.close(1011, 'WebSocket initialization error');
    }
  });

  // Express middleware
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '256kb' }));

  // Auth helpers
  const extractToken = (req: Request): string | null => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    return authHeader.slice(7).trim() || null;
  };

  const requireAuth = (req: AuthRequest, res: Response, next: NextFunction) => {
    const token = extractToken(req);
    const user = store.getUserByToken(token);
    if (!user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    req.user = user;
    next();
  };

  const requireAdmin = (req: AuthRequest, res: Response, next: NextFunction) => {
    const token = extractToken(req);
    const user = store.getUserByToken(token);
    if (!user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'Admin role required' });
      return;
    }
    req.user = user;
    next();
  };

  // --- API CONTRACT ROUTES ---

  // 1. Health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // 2. Auth status & bootstrap claim (only when env ADMIN_EMAIL/ADMIN_PASSWORD are unset and no admin exists yet)
  app.get('/api/auth/status', (_req, res) => {
    const envConfigured = store.isAdminConfiguredByEnv();
    const hasAdmin = store.hasAnyAdmin();
    res.json({
      adminConfigured: envConfigured || hasAdmin,
      canClaimAdmin: !envConfigured && !hasAdmin,
    });
  });

  app.post('/api/auth/admin-claim', (req, res) => {
    try {
      const { email, password, name } = req.body ?? {};
      if (typeof email !== 'string' || typeof password !== 'string') {
        res.status(400).json({ error: 'Email and password are required' });
        return;
      }
      const result = store.claimFirstAdmin({
        email,
        password,
        name: typeof name === 'string' ? name : 'Match Admin',
      });
      res.status(201).json(result);
    } catch (err) {
      const code = err instanceof Error ? err.message : 'ERROR';
      if (code === 'ADMIN_ALREADY_CONFIGURED') {
        res.status(403).json({ error: 'Admin account is already configured' });
        return;
      }
      if (code === 'INVALID_EMAIL') {
        res.status(400).json({ error: 'Please provide a valid email address' });
        return;
      }
      if (code === 'WEAK_PASSWORD') {
        res.status(400).json({ error: 'Password must be at least 6 characters' });
        return;
      }
      if (code === 'EMAIL_EXISTS') {
        res.status(409).json({ error: 'An account with this email already exists' });
        return;
      }
      res.status(500).json({ error: 'Failed to claim admin account' });
    }
  });

  // 3. Signup
  app.post('/api/auth/signup', (req, res) => {
    try {
      const { email, password, name } = req.body ?? {};
      if (typeof email !== 'string' || typeof password !== 'string' || typeof name !== 'string') {
        res.status(400).json({ error: 'email, password, and name are required' });
        return;
      }
      const result = store.signup({ email, password, name });
      res.status(201).json(result);
    } catch (err) {
      const code = err instanceof Error ? err.message : 'ERROR';
      if (code === 'EMAIL_EXISTS') {
        res.status(409).json({ error: 'Email is already registered' });
        return;
      }
      if (code === 'INVALID_EMAIL') {
        res.status(400).json({ error: 'Valid email is required' });
        return;
      }
      if (code === 'WEAK_PASSWORD') {
        res.status(400).json({ error: 'Password must be at least 6 characters' });
        return;
      }
      if (code === 'INVALID_NAME') {
        res.status(400).json({ error: 'Name must be at least 2 characters' });
        return;
      }
      res.status(500).json({ error: 'Unable to create account' });
    }
  });

  // 4. Login
  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'email and password are required' });
      return;
    }
    const result = store.login({ email, password });
    if (!result) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }
    res.json(result);
  });

  app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
    res.json({ user: req.user });
  });

  // 5. Matches list
  app.get('/api/matches', (_req, res) => {
    const matches = store.getMatches().map((m) => {
      const balls = store.getBalls(m.id);
      const scoreboard = computeScoreboard(m, balls);
      return {
        ...m,
        scoreboard,
        simulatorRunning: simulator.isRunning(m.id),
      };
    });
    res.json({ matches });
  });

  // 6. Balls since seq
  app.get('/api/matches/:id/balls', (req, res) => {
    const matchId = req.params.id;
    if (!store.getMatch(matchId)) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const sinceRaw = req.query.since;
    const sinceSeq = typeof sinceRaw === 'string' ? Number.parseInt(sinceRaw, 10) : 0;
    const balls = store.getBallsSince(matchId, Number.isFinite(sinceSeq) ? sinceSeq : 0);
    res.json({ balls });
  });

  // Full scorecard (for UI + offline PWA snapshot)
  app.get('/api/matches/:id/scorecard', (req, res) => {
    const match = store.getMatch(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const scorecard = computeFullScorecard(match, store.getBalls(match.id));
    res.json(scorecard);
  });

  // 7. Predictions
  app.post('/api/matches/:id/predictions', requireAuth, (req: AuthRequest, res) => {
    const matchId = req.params.id;
    const { innings, over, bucket } = req.body ?? {};
    const parsedInnings = Number(innings);
    const parsedOver = Number(over);

    if (parsedInnings !== 1 && parsedInnings !== 2) {
      res.status(400).json({ error: 'innings must be 1 or 2' });
      return;
    }
    if (!Number.isInteger(parsedOver) || parsedOver < 1) {
      res.status(400).json({ error: 'over must be a positive integer' });
      return;
    }
    if (!isPredictionBucket(bucket)) {
      res.status(400).json({ error: 'bucket must be "0-5", "6-10", or "11+"' });
      return;
    }

    const result = store.placePrediction({
      matchId,
      user: req.user!,
      innings: parsedInnings as 1 | 2,
      over: parsedOver,
      bucket,
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.status(201).json({
      prediction: result.prediction,
      leaderboard: store.getLeaderboard(matchId),
    });
  });

  app.get('/api/matches/:id/predictions/me', requireAuth, (req: AuthRequest, res) => {
    const matchId = req.params.id;
    if (!store.getMatch(matchId)) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    res.json({ predictions: store.getUserPredictions(matchId, req.user!.id) });
  });

  // 8. Leaderboard
  app.get('/api/matches/:id/leaderboard', (req, res) => {
    const matchId = req.params.id;
    if (!store.getMatch(matchId)) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    res.json({ leaderboard: store.getLeaderboard(matchId) });
  });

  // 9. Chat (GET history + POST rate-limited & AI moderated)
  app.get('/api/matches/:id/chat', (req, res) => {
    const matchId = req.params.id;
    if (!store.getMatch(matchId)) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    res.json({ messages: store.getChatMessages(matchId, 60) });
  });

  app.post('/api/matches/:id/chat', requireAuth, async (req: AuthRequest, res) => {
    const matchId = req.params.id;
    if (!store.getMatch(matchId)) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }

    const { text } = req.body ?? {};
    if (typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ error: 'Message text is required' });
      return;
    }
    if (text.trim().length > 300) {
      res.status(400).json({ error: 'Message must be 300 characters or fewer' });
      return;
    }

    // Rate limit: 5 messages per 10 seconds per user
    if (!store.checkChatRateLimit(req.user!.id)) {
      res.status(429).json({ error: 'Rate limit exceeded: max 5 messages every 10 seconds' });
      return;
    }

    // AI + deterministic moderation -> HTTP 422 for abuse
    const moderation = await moderateChatMessage(text.trim());
    if (!moderation.allowed) {
      res.status(422).json({ error: moderation.reason || 'Message rejected by moderation' });
      return;
    }

    const message = store.addChatMessage({
      matchId,
      user: req.user!,
      text: text.trim(),
    });

    broadcastToMatch(matchId, {
      type: 'chat',
      matchId,
      message,
    });

    res.status(201).json({ message });
  });

  // 10. Ask the match (strictly grounded in stored data)
  app.post('/api/matches/:id/ask', async (req, res) => {
    const match = store.getMatch(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const { question } = req.body ?? {};
    if (typeof question !== 'string' || !question.trim()) {
      res.status(400).json({ error: 'question is required' });
      return;
    }
    const answer = await askMatchAI(match, store.getBalls(match.id), question.trim());
    res.json({ answer });
  });

  // 11. AI Innings summary with 3 highlights
  app.post('/api/matches/:id/summary', async (req, res) => {
    const match = store.getMatch(req.params.id);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const inningsRaw = req.body?.innings;
    const inningsNumber = inningsRaw === 1 || inningsRaw === 2 ? inningsRaw : undefined;
    const summary = await generateInningsSummaryAI(match, store.getBalls(match.id), inningsNumber);
    res.json(summary);
  });

  // 12. Simulate (admin only)
  app.post('/api/matches/:id/simulate', requireAdmin, (req: AuthRequest, res) => {
    const matchId = req.params.id;
    const match = store.getMatch(matchId);
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }

    const action = typeof req.body?.action === 'string' ? req.body.action : 'step_and_start';
    const intervalMs = typeof req.body?.intervalMs === 'number' ? req.body.intervalMs : 2500;

    if (action === 'stop') {
      simulator.stop(matchId);
      res.json({ ok: true, running: false, matchId });
      return;
    }

    if (action === 'start') {
      simulator.start(matchId, intervalMs);
      const ball = simulator.step(matchId);
      res.json({ ok: true, running: true, matchId, intervalMs: simulator.getIntervalMs(matchId), ball });
      return;
    }

    if (action === 'step') {
      const ball = simulator.step(matchId);
      res.json({ ok: true, running: simulator.isRunning(matchId), matchId, ball });
      return;
    }

    // Default: advance one ball immediately and ensure simulator is running
    if (!simulator.isRunning(matchId)) {
      simulator.start(matchId, intervalMs);
    }
    const ball = simulator.step(matchId);
    res.json({ ok: true, running: true, matchId, ball });
  });

  // Unknown API route 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Seed initial opening balls on fresh boot so first view has immediate scoreboard data
  const shouldSeed = store.getBalls('demo').length === 0;
  if (shouldSeed && options.autoStartSimulator !== false) {
    for (let i = 0; i < 4; i += 1) {
      simulator.step('demo');
    }
  }

  if (options.autoStartSimulator !== false) {
    simulator.start('demo', options.simulatorIntervalMs ?? 2500);
  }

  const attachFrontend = async () => {
    if (options.disableVite) return;
    const isProd = process.env.NODE_ENV === 'production';
    const distDir = path.resolve(process.cwd(), 'dist');

    if (isProd && fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      const { createServer: createViteServer } = await import('vite');
      // Prevent Vite 8's @vite/client from opening a failing HMR WebSocket on port 24678
      // behind single-port reverse proxies (e.g. Cloud Run / AI Studio preview).
      if (process.env.DISABLE_HMR === undefined) {
        process.env.DISABLE_HMR = 'true';
      }
      if (process.env.DISABLE_HMR === 'true') {
        const noHmrViteClient = `
const styles = new Map();
export function updateStyle(id, content) {
  let style = styles.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    styles.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = styles.get(id);
  if (style) {
    style.remove();
    styles.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (!url.startsWith('.') && !url.startsWith('/')) return url;
  const [pathname, search] = url.split('?');
  return pathname + '?' + queryToInject + (search ? '&' + search : '');
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay extends HTMLElement {}
`;
        app.get('/@vite/client', (_req, res) => {
          res.type('application/javascript').send(noHmrViteClient);
        });
      }
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: false,
          ws: false,
        },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    }
  };

  const close = () =>
    new Promise<void>((resolve) => {
      simulator.stopAll();
      store.flushOnExit();
      wss.close(() => {
        server.close(() => resolve());
      });
    });

  return { app, server, wss, store, simulator, attachFrontend, close };
}

// Direct execution entry point
const isMainModule =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === path.resolve(process.cwd(), 'server.ts');

if (isMainModule) {
  const port = Number.parseInt(process.env.PORT || '3000', 10);
  const instance = createKrikbuzzServer({ autoStartSimulator: true, simulatorIntervalMs: 2500 });

  void instance.attachFrontend().then(() => {
    instance.server.listen(port, '0.0.0.0', () => {
      console.log(`Krikbuzz Live listening on http://localhost:${port}`);
    });
  });

  const handleShutdown = () => {
    void instance.close().then(() => process.exit(0));
  };
  process.on('SIGINT', handleShutdown);
  process.on('SIGTERM', handleShutdown);
}
