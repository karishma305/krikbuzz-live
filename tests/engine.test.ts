import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  type BallEvent,
  type MatchConfig,
  answerMatchQuestionFromData,
  buildComputedInningsSummary,
  calcRunRate,
  computeInningsTotals,
  formatOvers,
  getRunBucket,
  isOverStarted,
  scorePrediction,
} from '../src/shared/cricket.ts';
import { deterministicModerationCheck } from '../server/ai.ts';
import { KrikbuzzStore } from '../server/store.ts';
import os from 'os';
import path from 'path';
import fs from 'fs';

const sampleMatch: MatchConfig = {
  id: 'demo',
  title: 'Test XI vs Demo XI',
  series: 'Unit Test Series',
  format: 'T6',
  venue: 'Test Ground',
  oversPerInnings: 6,
  status: 'live',
  startedAt: new Date().toISOString(),
  teamA: { id: 'a', name: 'Test XI', shortName: 'TST', color: '#0B6B46', players: ['P1', 'P2', 'P3'], bowlers: ['B1'] },
  teamB: { id: 'b', name: 'Demo XI', shortName: 'DMO', color: '#B45309', players: ['D1', 'D2', 'D3'], bowlers: ['C1'] },
};

function makeBall(overrides: Partial<BallEvent>): BallEvent {
  return {
    type: 'ball',
    matchId: 'demo',
    seq: 1,
    innings: 1,
    over: 1,
    ballInOver: 1,
    overLabel: '0.1',
    batter: 'P1',
    nonStriker: 'P2',
    bowler: 'C1',
    runsBat: 1,
    runsExtra: 0,
    totalRuns: 1,
    extraType: 'none',
    isLegal: true,
    isWicket: false,
    commentary: 'Single taken.',
    commentarySource: 'template',
    timestamp: new Date().toISOString(),
    inningsRuns: 1,
    inningsWickets: 0,
    inningsLegalBalls: 1,
    inningsOvers: '0.1',
    runRate: 6,
    cycle: 1,
    ...overrides,
  };
}

describe('Cricket scoring engine', () => {
  it('formats overs from legal balls only', () => {
    assert.equal(formatOvers(0), '0.0');
    assert.equal(formatOvers(1), '0.1');
    assert.equal(formatOvers(5), '0.5');
    assert.equal(formatOvers(6), '1.0');
    assert.equal(formatOvers(14), '2.2');
  });

  it('calculates run rate correctly', () => {
    assert.equal(calcRunRate(0, 0), 0);
    assert.equal(calcRunRate(12, 6), 12);
    assert.equal(calcRunRate(10, 4), 15);
    assert.equal(calcRunRate(7, 6), 7);
  });

  it('excludes wides and no-balls from legal ball count while counting their runs', () => {
    const balls: BallEvent[] = [
      makeBall({ seq: 1, runsBat: 4, totalRuns: 4, isLegal: true }),
      makeBall({ seq: 2, runsBat: 0, runsExtra: 1, totalRuns: 1, extraType: 'wide', isLegal: false }),
      makeBall({ seq: 3, runsBat: 2, runsExtra: 1, totalRuns: 3, extraType: 'no_ball', isLegal: false }),
      makeBall({ seq: 4, runsBat: 0, totalRuns: 0, isLegal: true, isWicket: true, wicketType: 'bowled' }),
    ];
    const totals = computeInningsTotals(balls);
    assert.equal(totals.runs, 8);
    assert.equal(totals.wickets, 1);
    assert.equal(totals.legalBalls, 2);
    assert.equal(totals.overs, '0.2');
    assert.equal(totals.runRate, 24);
  });

  it('maps over runs into buckets and awards 10 exact / 3 adjacent / 0 miss', () => {
    assert.equal(getRunBucket(0), '0-5');
    assert.equal(getRunBucket(5), '0-5');
    assert.equal(getRunBucket(6), '6-10');
    assert.equal(getRunBucket(10), '6-10');
    assert.equal(getRunBucket(11), '11+');
    assert.equal(getRunBucket(24), '11+');

    assert.equal(scorePrediction('0-5', 4).points, 10);
    assert.equal(scorePrediction('6-10', 4).points, 3);
    assert.equal(scorePrediction('11+', 4).points, 0);
    assert.equal(scorePrediction('6-10', 14).points, 3);
    assert.equal(scorePrediction('0-5', 14).points, 0);
    assert.equal(scorePrediction('11+', 14).points, 10);
  });

  it('locks overs once the first ball of that over is bowled', () => {
    const balls = [makeBall({ innings: 1, over: 1, seq: 1 })];
    assert.equal(isOverStarted(balls, 1, 1), true);
    assert.equal(isOverStarted(balls, 1, 2), false);
    assert.equal(isOverStarted(balls, 2, 1), false);
  });

  it('flags abusive chat messages and allows normal cricket banter', () => {
    assert.equal(deterministicModerationCheck('What a six!').allowed, true);
    assert.equal(deterministicModerationCheck('Great bowling from Bumrah').allowed, true);
    assert.equal(deterministicModerationCheck('You are an idiot loser').allowed, false);
    assert.equal(deterministicModerationCheck('   ').allowed, false);
  });

  it('answers supported match questions from data and refuses unsupported ones', () => {
    const balls = [
      makeBall({ seq: 1, runsBat: 6, totalRuns: 6, inningsRuns: 6, inningsLegalBalls: 1, overLabel: '0.1' }),
    ];
    const scoreAns = answerMatchQuestionFromData(sampleMatch, balls, 'What is the current score?');
    assert.match(scoreAns, /6\/0/);
    const refuseAns = answerMatchQuestionFromData(sampleMatch, balls, 'What is the weather tomorrow?');
    assert.match(refuseAns, /don't have that information/i);
  });

  it('builds a computed innings summary with exactly 3 highlights', () => {
    const balls = [
      makeBall({ seq: 1, runsBat: 4, totalRuns: 4, inningsRuns: 4, inningsLegalBalls: 1, overLabel: '0.1' }),
    ];
    const summary = buildComputedInningsSummary(sampleMatch, balls, 1);
    assert.equal(summary.highlights.length, 3);
    assert.match(summary.summary, /4\/0/);
  });

  it('enforces chat rate limit of 5 messages per 10 seconds', () => {
    const tmp = path.join(os.tmpdir(), `kb_rate_${Date.now()}.json`);
    const store = new KrikbuzzStore(tmp);
    const now = 1_000_000;
    for (let i = 0; i < 5; i += 1) {
      assert.equal(store.checkChatRateLimit('u1', now + i * 100), true);
    }
    assert.equal(store.checkChatRateLimit('u1', now + 1000), false);
    assert.equal(store.checkChatRateLimit('u1', now + 10_500), true);
    store.flushOnExit();
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  });
});
