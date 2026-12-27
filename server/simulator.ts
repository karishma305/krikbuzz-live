import {
  type BallEvent,
  type ExtraType,
  type MatchConfig,
  calcRunRate,
  formatOvers,
  generateTemplateCommentary,
  getCycleBalls,
} from '../src/shared/cricket.ts';
import type { KrikbuzzStore } from './store.ts';
import { generateAICommentary } from './ai.ts';

interface InningsSimState {
  cycle: number;
  innings: 1 | 2;
  legalBalls: number;
  runs: number;
  wickets: number;
  strikerIdx: number;
  nonStrikerIdx: number;
  nextBatterIdx: number;
  target: number | null;
}

const WICKET_TYPES = ['caught', 'bowled', 'lbw', 'caught behind', 'run out'] as const;

export class MatchSimulator {
  private readonly store: KrikbuzzStore;
  private readonly onBall: (ball: BallEvent) => void;
  private readonly onCommentaryUpdate: (matchId: string, seq: number, commentary: string) => void;
  private readonly timers = new Map<string, ReturnType<typeof setInterval>>();
  private readonly intervalByMatch = new Map<string, number>();
  private readonly stateByMatch = new Map<string, InningsSimState>();
  private aiInFlight = 0;

  constructor(params: {
    store: KrikbuzzStore;
    onBall: (ball: BallEvent) => void;
    onCommentaryUpdate: (matchId: string, seq: number, commentary: string) => void;
  }) {
    this.store = params.store;
    this.onBall = params.onBall;
    this.onCommentaryUpdate = params.onCommentaryUpdate;
  }

  public isRunning(matchId: string): boolean {
    return this.timers.has(matchId);
  }

  public getIntervalMs(matchId: string): number {
    return this.intervalByMatch.get(matchId) ?? 2500;
  }

  public start(matchId: string, intervalMs = 2500): void {
    const safeInterval = Math.max(500, Math.min(3000, Math.floor(intervalMs)));
    this.stop(matchId);
    this.intervalByMatch.set(matchId, safeInterval);
    const timer = setInterval(() => {
      try {
        this.step(matchId);
      } catch (err) {
        console.error(`Simulator error for match ${matchId}:`, err);
      }
    }, safeInterval);
    this.timers.set(matchId, timer);
  }

  public stop(matchId: string): void {
    const existing = this.timers.get(matchId);
    if (existing) {
      clearInterval(existing);
      this.timers.delete(matchId);
    }
  }

  public stopAll(): void {
    for (const timer of this.timers.values()) {
      clearInterval(timer);
    }
    this.timers.clear();
  }

  private getOrInitState(match: MatchConfig): InningsSimState {
    const cached = this.stateByMatch.get(match.id);
    if (cached) return cached;

    const cycleBalls = getCycleBalls(this.store.getBalls(match.id));
    if (cycleBalls.length === 0) {
      const fresh: InningsSimState = {
        cycle: 1,
        innings: 1,
        legalBalls: 0,
        runs: 0,
        wickets: 0,
        strikerIdx: 0,
        nonStrikerIdx: 1,
        nextBatterIdx: 2,
        target: null,
      };
      this.stateByMatch.set(match.id, fresh);
      return fresh;
    }

    const last = cycleBalls[cycleBalls.length - 1];
    const inn1Balls = cycleBalls.filter((b) => b.innings === 1);
    const inn1Runs = inn1Balls.reduce((s, b) => s + b.totalRuns, 0);

    const battingTeam = last.innings === 1 ? match.teamA : match.teamB;
    const strikerIdx = Math.max(0, battingTeam.players.indexOf(last.batter));
    const nonStrikerIdx = Math.max(1, battingTeam.players.indexOf(last.nonStriker));
    const uniqueBatters = new Set(cycleBalls.filter((b) => b.innings === last.innings).map((b) => b.batter));
    const nextBatterIdx = Math.min(battingTeam.players.length - 1, Math.max(2, uniqueBatters.size));

    const restored: InningsSimState = {
      cycle: last.cycle,
      innings: last.innings,
      legalBalls: last.inningsLegalBalls,
      runs: last.inningsRuns,
      wickets: last.inningsWickets,
      strikerIdx,
      nonStrikerIdx: strikerIdx === nonStrikerIdx ? (strikerIdx + 1) % battingTeam.players.length : nonStrikerIdx,
      nextBatterIdx,
      target: last.innings === 2 ? inn1Runs + 1 : null,
    };
    this.stateByMatch.set(match.id, restored);
    return restored;
  }

  public step(matchId: string): BallEvent {
    const match = this.store.getMatch(matchId);
    if (!match) {
      throw new Error(`Match ${matchId} not found`);
    }

    const state = this.getOrInitState(match);
    const maxLegalBalls = match.oversPerInnings * 6;

    // Handle innings break or full match loop so "demo" runs forever cleanly
    const inningsDone = state.legalBalls >= maxLegalBalls || state.wickets >= 10;
    const targetChased = state.innings === 2 && state.target !== null && state.runs >= state.target;

    if (inningsDone || targetChased) {
      if (state.innings === 1) {
        state.innings = 2;
        state.target = state.runs + 1;
        state.legalBalls = 0;
        state.runs = 0;
        state.wickets = 0;
        state.strikerIdx = 0;
        state.nonStrikerIdx = 1;
        state.nextBatterIdx = 2;
      } else {
        // Loop forever with strictly increasing cycle and seq
        state.cycle += 1;
        state.innings = 1;
        state.target = null;
        state.legalBalls = 0;
        state.runs = 0;
        state.wickets = 0;
        state.strikerIdx = 0;
        state.nonStrikerIdx = 1;
        state.nextBatterIdx = 2;
      }
    }

    const battingTeam = state.innings === 1 ? match.teamA : match.teamB;
    const bowlingTeam = state.innings === 1 ? match.teamB : match.teamA;

    const overNumber = Math.floor(state.legalBalls / 6) + 1;
    const legalBallInOverBefore = state.legalBalls % 6;
    const bowler = bowlingTeam.bowlers[(overNumber - 1) % bowlingTeam.bowlers.length];
    const batter = battingTeam.players[state.strikerIdx % battingTeam.players.length];
    const nonStriker = battingTeam.players[state.nonStrikerIdx % battingTeam.players.length];

    // Pick realistic T6 outcome distribution
    const roll = Math.random();
    let runsBat = 0;
    let runsExtra = 0;
    let extraType: ExtraType = 'none';
    let isLegal = true;
    let isWicket = false;
    let wicketType: string | undefined;

    if (roll < 0.065) {
      // Wide (illegal delivery)
      extraType = 'wide';
      runsExtra = Math.random() < 0.15 ? 2 : 1;
      isLegal = false;
    } else if (roll < 0.095) {
      // No-ball (illegal delivery)
      extraType = 'no_ball';
      runsExtra = 1;
      runsBat = Math.random() < 0.3 ? 4 : Math.random() < 0.5 ? 1 : 0;
      isLegal = false;
    } else if (roll < 0.12) {
      // Leg-bye
      extraType = 'leg_bye';
      runsExtra = Math.random() < 0.3 ? 2 : 1;
    } else if (roll < 0.195) {
      // Wicket
      isWicket = true;
      wicketType = WICKET_TYPES[Math.floor(Math.random() * WICKET_TYPES.length)];
      if (wicketType === 'run out' && Math.random() < 0.5) {
        runsBat = 1;
      }
    } else if (roll < 0.34) {
      runsBat = 0;
    } else if (roll < 0.62) {
      runsBat = 1;
    } else if (roll < 0.77) {
      runsBat = 2;
    } else if (roll < 0.90) {
      runsBat = 4;
    } else {
      runsBat = 6;
    }

    const totalRuns = runsBat + runsExtra;
    if (isLegal) {
      state.legalBalls += 1;
    }
    state.runs += totalRuns;
    if (isWicket) {
      state.wickets += 1;
    }

    const ballInOver = isLegal ? ((state.legalBalls - 1) % 6) + 1 : legalBallInOverBefore + 1;
    const overLabel = formatOvers(state.legalBalls);
    const seq = this.store.getNextSeq(match.id);

    const commentary = generateTemplateCommentary({
      overLabel,
      batter,
      bowler,
      runsBat,
      runsExtra,
      extraType,
      isWicket,
      wicketType,
    });

    const ball: BallEvent = {
      type: 'ball',
      matchId: match.id,
      seq,
      innings: state.innings,
      over: overNumber,
      ballInOver,
      overLabel,
      batter,
      nonStriker,
      bowler,
      runsBat,
      runsExtra,
      totalRuns,
      extraType,
      isLegal,
      isWicket,
      wicketType,
      dismissedBatter: isWicket ? batter : undefined,
      commentary,
      commentarySource: 'template',
      timestamp: new Date().toISOString(),
      inningsRuns: state.runs,
      inningsWickets: state.wickets,
      inningsLegalBalls: state.legalBalls,
      inningsOvers: overLabel,
      runRate: calcRunRate(state.runs, state.legalBalls),
      cycle: state.cycle,
    };

    // Update strike / crease after ball
    if (isWicket) {
      state.strikerIdx = state.nextBatterIdx % battingTeam.players.length;
      state.nextBatterIdx += 1;
    } else if (runsBat % 2 === 1 || (extraType === 'leg_bye' && runsExtra % 2 === 1)) {
      const tmp = state.strikerIdx;
      state.strikerIdx = state.nonStrikerIdx;
      state.nonStrikerIdx = tmp;
    }

    // End of over strike swap
    if (isLegal && state.legalBalls % 6 === 0) {
      const tmp = state.strikerIdx;
      state.strikerIdx = state.nonStrikerIdx;
      state.nonStrikerIdx = tmp;
    }

    // Persist immediately and emit synchronously so every client receives every ball fast
    this.store.appendBall(match.id, ball);
    this.onBall(ball);

    // Non-blocking AI commentary upgrade (never delays ball broadcast)
    if (this.aiInFlight < 2 && (isWicket || runsBat >= 4 || Math.random() < 0.35)) {
      this.aiInFlight += 1;
      void generateAICommentary(ball)
        .then((aiLine) => {
          if (aiLine) {
            this.store.updateBallCommentary(match.id, ball.seq, aiLine);
            this.onCommentaryUpdate(match.id, ball.seq, aiLine);
          }
        })
        .catch(() => {
          // Keep template commentary silently on failure
        })
        .finally(() => {
          this.aiInFlight = Math.max(0, this.aiInFlight - 1);
        });
    }

    return ball;
  }
}
