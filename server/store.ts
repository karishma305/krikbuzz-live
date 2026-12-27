import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  type BallEvent,
  type ChatMessage,
  type LeaderboardEntry,
  type MatchConfig,
  type PredictionBucket,
  type PredictionRecord,
  type PublicUser,
  type UserRole,
  getCycleBalls,
  isOverStarted,
  scorePrediction,
} from '../src/shared/cricket.ts';

interface StoredUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  salt: string;
  passwordHash: string;
  createdAt: string;
}

interface StoredSession {
  token: string;
  userId: string;
  createdAt: string;
  expiresAt: number;
}

export interface PersistedData {
  version: number;
  users: StoredUser[];
  sessions: StoredSession[];
  matches: MatchConfig[];
  ballsByMatch: Record<string, BallEvent[]>;
  predictionsByMatch: Record<string, PredictionRecord[]>;
  chatByMatch: Record<string, ChatMessage[]>;
  lastSeqByMatch: Record<string, number>;
}

const DEFAULT_MATCH_DEMO: MatchConfig = {
  id: 'demo',
  title: 'Mumbai Mavericks vs Chennai Kings',
  series: 'Krikbuzz Premier Cup · Live Demo',
  format: 'T6 Express',
  venue: 'Wankhede Floodlight Ground, Mumbai',
  oversPerInnings: 6,
  status: 'live',
  startedAt: new Date().toISOString(),
  teamA: {
    id: 'mmi',
    name: 'Mumbai Mavericks',
    shortName: 'MUM',
    color: '#0B6B46',
    players: [
      'A. Sharma',
      'R. Kulkarni',
      'S. Iyer',
      'K. Verma',
      'N. Deshmukh',
      'T. Patel',
      'H. Singh',
      'V. Rao',
      'D. Nair',
      'M. Joshi',
      'P. Chavan',
    ],
    bowlers: ['J. Bumrah', 'S. Thakur', 'R. Chahar', 'A. Madhwal'],
  },
  teamB: {
    id: 'chk',
    name: 'Chennai Kings',
    shortName: 'CHE',
    color: '#B45309',
    players: [
      'R. Gaikwad',
      'D. Conway',
      'A. Rahane',
      'S. Dube',
      'R. Jadeja',
      'M. Ali',
      'MS. Rao',
      'D. Chahar',
      'M. Pathirana',
      'T. Deshpande',
      'M. Theekshana',
    ],
    bowlers: ['D. Chahar', 'M. Pathirana', 'R. Jadeja', 'M. Theekshana'],
  },
};

const MAX_BALLS_PER_MATCH = 360;
const MAX_CHAT_PER_MATCH = 150;
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export function hashPassword(password: string, existingSalt?: string): { salt: string; hash: string } {
  const salt = existingSalt ?? crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

export function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function toPublicUser(user: StoredUser): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  };
}

export class KrikbuzzStore {
  private readonly filePath: string;
  private data: PersistedData;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly chatRateBuckets = new Map<string, number[]>();

  constructor(customFilePath?: string) {
    const baseDir = path.resolve(process.cwd(), 'data');
    this.filePath = customFilePath
      ? path.resolve(customFilePath)
      : path.join(baseDir, 'krikbuzz.json');
    this.data = this.createEmptyState();
    this.loadFromDisk();
    this.ensureDefaultMatch();
    this.seedAdminFromEnv();
  }

  private createEmptyState(): PersistedData {
    return {
      version: 1,
      users: [],
      sessions: [],
      matches: [],
      ballsByMatch: {},
      predictionsByMatch: {},
      chatByMatch: {},
      lastSeqByMatch: {},
    };
  }

  private loadFromDisk(): void {
    try {
      if (!fs.existsSync(this.filePath)) {
        return;
      }
      const raw = fs.readFileSync(this.filePath, 'utf8');
      if (!raw.trim()) return;
      const parsed = JSON.parse(raw) as Partial<PersistedData>;
      this.data = {
        version: 1,
        users: Array.isArray(parsed.users) ? parsed.users : [],
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        matches: Array.isArray(parsed.matches) ? parsed.matches : [],
        ballsByMatch: parsed.ballsByMatch && typeof parsed.ballsByMatch === 'object' ? parsed.ballsByMatch : {},
        predictionsByMatch:
          parsed.predictionsByMatch && typeof parsed.predictionsByMatch === 'object' ? parsed.predictionsByMatch : {},
        chatByMatch: parsed.chatByMatch && typeof parsed.chatByMatch === 'object' ? parsed.chatByMatch : {},
        lastSeqByMatch:
          parsed.lastSeqByMatch && typeof parsed.lastSeqByMatch === 'object' ? parsed.lastSeqByMatch : {},
      };
    } catch (err) {
      console.error('Failed to load local JSON store, starting fresh:', err);
      this.data = this.createEmptyState();
    }
  }

  public scheduleSave(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.saveNow();
    }, 120);
  }

  public saveNow(): void {
    try {
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.filePath);
    } catch (err) {
      console.error('Failed to persist store to disk:', err);
    }
  }

  public flushOnExit(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.saveNow();
  }

  private ensureDefaultMatch(): void {
    if (!this.data.matches.some((m) => m.id === 'demo')) {
      this.data.matches.push(DEFAULT_MATCH_DEMO);
      this.data.ballsByMatch['demo'] = this.data.ballsByMatch['demo'] ?? [];
      this.data.predictionsByMatch['demo'] = this.data.predictionsByMatch['demo'] ?? [];
      this.data.chatByMatch['demo'] = this.data.chatByMatch['demo'] ?? [];
      this.data.lastSeqByMatch['demo'] = this.data.lastSeqByMatch['demo'] ?? 0;
      this.saveNow();
    }
  }

  public seedAdminFromEnv(): void {
    const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD || '';
    if (!adminEmail || !adminPassword) {
      return;
    }

    const existing = this.data.users.find((u) => u.email === adminEmail);
    const { salt, hash } = hashPassword(adminPassword);
    if (existing) {
      existing.role = 'admin';
      existing.salt = salt;
      existing.passwordHash = hash;
    } else {
      this.data.users.push({
        id: `usr_admin_${crypto.randomBytes(6).toString('hex')}`,
        email: adminEmail,
        name: 'Match Admin',
        role: 'admin',
        salt,
        passwordHash: hash,
        createdAt: new Date().toISOString(),
      });
    }
    this.saveNow();
  }

  public isAdminConfiguredByEnv(): boolean {
    return Boolean((process.env.ADMIN_EMAIL || '').trim() && process.env.ADMIN_PASSWORD);
  }

  public hasAnyAdmin(): boolean {
    return this.data.users.some((u) => u.role === 'admin');
  }

  public claimFirstAdmin(input: { email: string; password: string; name: string }): { token: string; user: PublicUser } {
    if (this.isAdminConfiguredByEnv() || this.hasAnyAdmin()) {
      throw new Error('ADMIN_ALREADY_CONFIGURED');
    }
    const email = input.email.trim().toLowerCase();
    const name = input.name.trim() || 'Match Admin';
    if (!email || !email.includes('@')) {
      throw new Error('INVALID_EMAIL');
    }
    if (!input.password || input.password.length < 6) {
      throw new Error('WEAK_PASSWORD');
    }
    if (this.data.users.some((u) => u.email === email)) {
      throw new Error('EMAIL_EXISTS');
    }
    const { salt, hash } = hashPassword(input.password);
    const user: StoredUser = {
      id: `usr_admin_${crypto.randomBytes(6).toString('hex')}`,
      email,
      name,
      role: 'admin',
      salt,
      passwordHash: hash,
      createdAt: new Date().toISOString(),
    };
    this.data.users.push(user);
    const token = this.createSession(user.id);
    this.saveNow();
    return { token, user: toPublicUser(user) };
  }

  public signup(input: { email: string; password: string; name: string }): { token: string; user: PublicUser } {
    const email = input.email.trim().toLowerCase();
    const name = input.name.trim();
    if (!email || !email.includes('@')) {
      throw new Error('INVALID_EMAIL');
    }
    if (!input.password || input.password.length < 6) {
      throw new Error('WEAK_PASSWORD');
    }
    if (!name || name.length < 2) {
      throw new Error('INVALID_NAME');
    }
    if (this.data.users.some((u) => u.email === email)) {
      throw new Error('EMAIL_EXISTS');
    }

    const { salt, hash } = hashPassword(input.password);
    const user: StoredUser = {
      id: `usr_${crypto.randomBytes(6).toString('hex')}`,
      email,
      name: name.slice(0, 60),
      role: 'fan', // Server-enforced role
      salt,
      passwordHash: hash,
      createdAt: new Date().toISOString(),
    };
    this.data.users.push(user);
    const token = this.createSession(user.id);
    this.saveNow();
    return { token, user: toPublicUser(user) };
  }

  public login(input: { email: string; password: string }): { token: string; user: PublicUser } | null {
    const email = input.email.trim().toLowerCase();
    const user = this.data.users.find((u) => u.email === email);
    if (!user) return null;
    if (!verifyPassword(input.password, user.salt, user.passwordHash)) {
      return null;
    }
    const token = this.createSession(user.id);
    this.scheduleSave();
    return { token, user: toPublicUser(user) };
  }

  private createSession(userId: string): string {
    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    // Prune expired sessions
    this.data.sessions = this.data.sessions.filter((s) => s.expiresAt > now).slice(-200);
    this.data.sessions.push({
      token,
      userId,
      createdAt: new Date(now).toISOString(),
      expiresAt: now + SESSION_TTL_MS,
    });
    return token;
  }

  public getUserByToken(token: string | undefined | null): PublicUser | null {
    if (!token) return null;
    const now = Date.now();
    const session = this.data.sessions.find((s) => s.token === token && s.expiresAt > now);
    if (!session) return null;
    const user = this.data.users.find((u) => u.id === session.userId);
    if (!user) return null;
    return toPublicUser(user);
  }

  public getMatches(): MatchConfig[] {
    return this.data.matches;
  }

  public getMatch(matchId: string): MatchConfig | undefined {
    return this.data.matches.find((m) => m.id === matchId);
  }

  public getBalls(matchId: string): BallEvent[] {
    return this.data.ballsByMatch[matchId] ?? [];
  }

  public getBallsSince(matchId: string, sinceSeq: number): BallEvent[] {
    const balls = this.getBalls(matchId);
    const safeSince = Number.isFinite(sinceSeq) ? sinceSeq : 0;
    return balls.filter((b) => b.seq > safeSince).sort((a, b) => a.seq - b.seq);
  }

  public getNextSeq(matchId: string): number {
    const current = this.data.lastSeqByMatch[matchId] ?? 0;
    return current + 1;
  }

  public appendBall(matchId: string, ball: BallEvent): BallEvent[] {
    const list = this.data.ballsByMatch[matchId] ?? [];
    list.push(ball);
    this.data.lastSeqByMatch[matchId] = Math.max(this.data.lastSeqByMatch[matchId] ?? 0, ball.seq);
    if (list.length > MAX_BALLS_PER_MATCH) {
      list.splice(0, list.length - MAX_BALLS_PER_MATCH);
    }
    this.data.ballsByMatch[matchId] = list;

    // Score any pending predictions whose over just completed
    const newlyScored = this.scoreCompletedOvers(matchId);
    this.scheduleSave();
    return newlyScored;
  }

  public updateBallCommentary(matchId: string, seq: number, commentary: string): BallEvent | null {
    const list = this.data.ballsByMatch[matchId];
    if (!list) return null;
    const ball = list.find((b) => b.seq === seq);
    if (!ball) return null;
    ball.commentary = commentary;
    ball.commentarySource = 'ai';
    this.scheduleSave();
    return ball;
  }

  public placePrediction(params: {
    matchId: string;
    user: PublicUser;
    innings: 1 | 2;
    over: number;
    bucket: PredictionBucket;
  }): { prediction: PredictionRecord } | { error: string; status: number } {
    const match = this.getMatch(params.matchId);
    if (!match) return { error: 'Match not found', status: 404 };

    if (params.innings !== 1 && params.innings !== 2) {
      return { error: 'Innings must be 1 or 2', status: 400 };
    }
    if (!Number.isInteger(params.over) || params.over < 1 || params.over > match.oversPerInnings) {
      return { error: `Over must be an integer between 1 and ${match.oversPerInnings}`, status: 400 };
    }

    const cycleBalls = getCycleBalls(this.getBalls(params.matchId));
    const currentCycle = cycleBalls.length > 0 ? cycleBalls[cycleBalls.length - 1].cycle : 1;

    if (isOverStarted(cycleBalls, params.innings, params.over)) {
      return { error: `Over ${params.over} of innings ${params.innings} has already started and is locked`, status: 409 };
    }

    const list = this.data.predictionsByMatch[params.matchId] ?? [];
    const duplicate = list.find(
      (p) =>
        p.userId === params.user.id &&
        p.cycle === currentCycle &&
        p.innings === params.innings &&
        p.over === params.over,
    );
    if (duplicate) {
      return { error: 'You have already placed a prediction for this over', status: 409 };
    }

    const prediction: PredictionRecord = {
      id: `pred_${crypto.randomBytes(6).toString('hex')}`,
      matchId: params.matchId,
      userId: params.user.id,
      userName: params.user.name,
      cycle: currentCycle,
      innings: params.innings,
      over: params.over,
      bucket: params.bucket,
      createdAt: new Date().toISOString(),
      scored: false,
    };

    list.push(prediction);
    this.data.predictionsByMatch[params.matchId] = list;
    this.scheduleSave();
    return { prediction };
  }

  public getUserPredictions(matchId: string, userId: string): PredictionRecord[] {
    const list = this.data.predictionsByMatch[matchId] ?? [];
    return list
      .filter((p) => p.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public scoreCompletedOvers(matchId: string): BallEvent[] {
    const preds = this.data.predictionsByMatch[matchId] ?? [];
    const pending = preds.filter((p) => !p.scored);
    if (pending.length === 0) return [];

    const allBalls = this.getBalls(matchId);
    const updatedBalls: BallEvent[] = [];

    for (const pred of pending) {
      const overBalls = allBalls.filter(
        (b) => b.cycle === pred.cycle && b.innings === pred.innings && b.over === pred.over,
      );
      if (overBalls.length === 0) continue;

      const legalCount = overBalls.filter((b) => b.isLegal).length;
      const cycleMovedPast =
        allBalls.some((b) => b.cycle > pred.cycle) ||
        (pred.innings === 1 && allBalls.some((b) => b.cycle === pred.cycle && b.innings === 2));
      const allOut = overBalls[overBalls.length - 1].inningsWickets >= 10;

      if (legalCount >= 6 || cycleMovedPast || allOut) {
        const actualRuns = overBalls.reduce((sum, b) => sum + b.totalRuns, 0);
        const result = scorePrediction(pred.bucket, actualRuns);
        pred.scored = true;
        pred.actualRuns = actualRuns;
        pred.actualBucket = result.actualBucket;
        pred.pointsAwarded = result.points;
        updatedBalls.push(overBalls[overBalls.length - 1]);
      }
    }

    if (updatedBalls.length > 0) {
      this.scheduleSave();
    }
    return updatedBalls;
  }

  public getLeaderboard(matchId: string): LeaderboardEntry[] {
    const preds = this.data.predictionsByMatch[matchId] ?? [];
    const map = new Map<string, Omit<LeaderboardEntry, 'rank'>>();

    for (const p of preds) {
      if (!map.has(p.userId)) {
        map.set(p.userId, {
          userId: p.userId,
          name: p.userName,
          points: 0,
          exactHits: 0,
          adjacentHits: 0,
          predictionsScored: 0,
        });
      }
      if (!p.scored) continue;
      const entry = map.get(p.userId)!;
      const pts = p.pointsAwarded ?? 0;
      entry.points += pts;
      entry.predictionsScored += 1;
      if (pts === 10) entry.exactHits += 1;
      else if (pts === 3) entry.adjacentHits += 1;
    }

    return Array.from(map.values())
      .sort((a, b) => b.points - a.points || b.exactHits - a.exactHits || a.name.localeCompare(b.name))
      .map((entry, idx) => ({
        rank: idx + 1,
        ...entry,
      }));
  }

  public checkChatRateLimit(userId: string, nowMs = Date.now(), limit = 5, windowMs = 10_000): boolean {
    const timestamps = (this.chatRateBuckets.get(userId) ?? []).filter((t) => nowMs - t < windowMs);
    if (timestamps.length >= limit) {
      this.chatRateBuckets.set(userId, timestamps);
      return false;
    }
    timestamps.push(nowMs);
    this.chatRateBuckets.set(userId, timestamps);
    return true;
  }

  public addChatMessage(params: { matchId: string; user: PublicUser; text: string }): ChatMessage {
    const msg: ChatMessage = {
      id: `chat_${crypto.randomBytes(6).toString('hex')}`,
      matchId: params.matchId,
      userId: params.user.id,
      userName: params.user.name,
      role: params.user.role,
      text: params.text.trim(),
      timestamp: new Date().toISOString(),
    };
    const list = this.data.chatByMatch[params.matchId] ?? [];
    list.push(msg);
    if (list.length > MAX_CHAT_PER_MATCH) {
      list.splice(0, list.length - MAX_CHAT_PER_MATCH);
    }
    this.data.chatByMatch[params.matchId] = list;
    this.scheduleSave();
    return msg;
  }

  public getChatMessages(matchId: string, limit = 50): ChatMessage[] {
    const list = this.data.chatByMatch[matchId] ?? [];
    return list.slice(-limit);
  }
}
