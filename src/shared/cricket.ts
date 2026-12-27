export type UserRole = 'fan' | 'admin';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export type ExtraType = 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye';
export type PredictionBucket = '0-5' | '6-10' | '11+';

export interface BallEvent {
  type: 'ball';
  matchId: string;
  seq: number;
  innings: 1 | 2;
  /** 1-indexed over number */
  over: number;
  /** 1-indexed legal ball within the over (for extras like wide/nb, repeats current legal count + 1 or 0-based display) */
  ballInOver: number;
  /** Cricket notation e.g. "0.1", "2.6" */
  overLabel: string;
  batter: string;
  nonStriker: string;
  bowler: string;
  /** Runs off the bat */
  runsBat: number;
  /** Extra runs (e.g. 1 for wide/no-ball, 1-4 for bye/leg-bye) */
  runsExtra: number;
  /** Total runs added to team score */
  totalRuns: number;
  extraType: ExtraType;
  isLegal: boolean;
  isWicket: boolean;
  wicketType?: string;
  dismissedBatter?: string;
  commentary: string;
  commentarySource: 'template' | 'ai';
  timestamp: string;
  /** Snapshot cumulative innings totals after this ball */
  inningsRuns: number;
  inningsWickets: number;
  inningsLegalBalls: number;
  inningsOvers: string;
  runRate: number;
  /** Match loop iteration number */
  cycle: number;
}

export interface TeamInfo {
  id: string;
  name: string;
  shortName: string;
  color: string;
  players: string[];
  bowlers: string[];
}

export interface MatchConfig {
  id: string;
  title: string;
  series: string;
  format: string;
  venue: string;
  oversPerInnings: number;
  teamA: TeamInfo;
  teamB: TeamInfo;
  status: 'live' | 'innings_break' | 'completed';
  startedAt: string;
}

export interface ScoreboardSummary {
  matchId: string;
  innings: 1 | 2;
  battingTeam: string;
  battingShort: string;
  bowlingTeam: string;
  bowlingShort: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  target: number | null;
  requiredRunRate: number | null;
  runsNeeded: number | null;
  ballsRemaining: number;
  currentOverNumber: number;
  nextPredictableOver: number;
  isOverLocked: (innings: 1 | 2, over: number) => boolean;
  innings1: {
    team: string;
    short: string;
    runs: number;
    wickets: number;
    legalBalls: number;
    overs: string;
    runRate: number;
  };
  innings2: {
    team: string;
    short: string;
    runs: number;
    wickets: number;
    legalBalls: number;
    overs: string;
    runRate: number;
  } | null;
  currentOverBalls: BallEvent[];
  lastBall: BallEvent | null;
  statusText: string;
  cycle: number;
}

export interface BatterStat {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal: string;
}

export interface BowlerStat {
  name: string;
  legalBalls: number;
  overs: string;
  runsConceded: number;
  wickets: number;
  wides: number;
  noBalls: number;
  economy: number;
}

export interface FallOfWicket {
  wicketNumber: number;
  score: number;
  overs: string;
  batter: string;
}

export interface OverSummary {
  innings: 1 | 2;
  over: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  completed: boolean;
  bucket: PredictionBucket;
  balls: Array<{
    seq: number;
    label: string;
    isWicket: boolean;
    runsBat: number;
    extraType: ExtraType;
  }>;
}

export interface InningsScorecard {
  innings: 1 | 2;
  battingTeam: string;
  battingShort: string;
  bowlingTeam: string;
  bowlingShort: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: {
    total: number;
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
  };
  batters: BatterStat[];
  bowlers: BowlerStat[];
  fallOfWickets: FallOfWicket[];
  overSummaries: OverSummary[];
}

export interface FullScorecard {
  matchId: string;
  title: string;
  venue: string;
  series: string;
  statusText: string;
  updatedAt: string;
  cycle: number;
  innings: InningsScorecard[];
}

export interface PredictionRecord {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  cycle: number;
  innings: 1 | 2;
  over: number;
  bucket: PredictionBucket;
  createdAt: string;
  scored: boolean;
  actualRuns?: number;
  actualBucket?: PredictionBucket;
  pointsAwarded?: number;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exactHits: number;
  adjacentHits: number;
  predictionsScored: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  role: UserRole;
  text: string;
  timestamp: string;
}

export interface InningsSummaryResponse {
  matchId: string;
  innings: 1 | 2;
  battingTeam: string;
  summary: string;
  highlights: string[];
  generatedAt: string;
  source: 'ai' | 'computed';
}

export const PREDICTION_BUCKETS: PredictionBucket[] = ['0-5', '6-10', '11+'];

export function formatOvers(legalBalls: number): string {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  const completed = Math.floor(safeBalls / 6);
  const remainder = safeBalls % 6;
  return `${completed}.${remainder}`;
}

export function calcRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function calcStrikeRate(runs: number, balls: number): number {
  if (balls <= 0) return 0;
  return Number(((runs * 100) / balls).toFixed(1));
}

export function calcEconomy(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function getRunBucket(runsInOver: number): PredictionBucket {
  if (runsInOver <= 5) return '0-5';
  if (runsInOver <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(predicted: PredictionBucket, actualRuns: number): {
  actualBucket: PredictionBucket;
  points: number;
  outcome: 'exact' | 'adjacent' | 'miss';
} {
  const actualBucket = getRunBucket(actualRuns);
  if (predicted === actualBucket) {
    return { actualBucket, points: 10, outcome: 'exact' };
  }
  const predIdx = PREDICTION_BUCKETS.indexOf(predicted);
  const actIdx = PREDICTION_BUCKETS.indexOf(actualBucket);
  if (Math.abs(predIdx - actIdx) === 1) {
    return { actualBucket, points: 3, outcome: 'adjacent' };
  }
  return { actualBucket, points: 0, outcome: 'miss' };
}

export function isPredictionBucket(value: unknown): value is PredictionBucket {
  return typeof value === 'string' && PREDICTION_BUCKETS.includes(value as PredictionBucket);
}

export function isOverStarted(ballsInCurrentCycle: BallEvent[], innings: 1 | 2, over: number): boolean {
  if (over < 1) return true;
  // An over is locked as soon as any ball in that innings/over has been bowled,
  // or if the innings has already moved past it (or moved to innings 2 when predicting innings 1).
  if (innings === 1 && ballsInCurrentCycle.some((b) => b.innings === 2)) {
    return true;
  }
  return ballsInCurrentCycle.some((b) => b.innings === innings && b.over >= over);
}

export function buildBallOutcomeLabel(ball: Pick<BallEvent, 'isWicket' | 'extraType' | 'runsBat' | 'runsExtra'>): string {
  if (ball.isWicket) return 'W';
  if (ball.extraType === 'wide') {
    return ball.runsExtra > 1 ? `${ball.runsExtra}Wd` : 'Wd';
  }
  if (ball.extraType === 'no_ball') {
    return ball.runsBat > 0 ? `${ball.runsBat + ball.runsExtra}Nb` : 'Nb';
  }
  if (ball.extraType === 'bye') return `${ball.runsExtra}B`;
  if (ball.extraType === 'leg_bye') return `${ball.runsExtra}Lb`;
  return String(ball.runsBat);
}

export function generateTemplateCommentary(params: {
  overLabel: string;
  batter: string;
  bowler: string;
  runsBat: number;
  runsExtra: number;
  extraType: ExtraType;
  isWicket: boolean;
  wicketType?: string;
}): string {
  const { batter, bowler, runsBat, runsExtra, extraType, isWicket, wicketType } = params;
  if (isWicket) {
    const how = wicketType || 'out';
    return `WICKET! ${bowler} strikes as ${batter} is dismissed (${how}).`;
  }
  if (extraType === 'wide') {
    return `Wide ball from ${bowler}, ${runsExtra} extra run${runsExtra === 1 ? '' : 's'} added.`;
  }
  if (extraType === 'no_ball') {
    const total = runsBat + runsExtra;
    return `No-ball by ${bowler}; ${batter} takes ${total} total run${total === 1 ? '' : 's'} off the free chance.`;
  }
  if (extraType === 'bye') {
    return `${runsExtra} bye${runsExtra === 1 ? '' : 's'} sneaked past the keeper off ${bowler}.`;
  }
  if (extraType === 'leg_bye') {
    return `${runsExtra} leg-bye${runsExtra === 1 ? '' : 's'} deflected off the pads of ${batter}.`;
  }
  if (runsBat === 6) {
    return `SIX! ${batter} launches ${bowler} cleanly over the boundary rope.`;
  }
  if (runsBat === 4) {
    return `FOUR! ${batter} threads the gap beautifully off ${bowler}.`;
  }
  if (runsBat === 0) {
    return `Dot ball. ${bowler} keeps it tight to ${batter}.`;
  }
  return `${batter} works ${bowler} away for ${runsBat} run${runsBat === 1 ? '' : 's'}.`;
}

export function getCycleBalls(balls: BallEvent[]): BallEvent[] {
  if (balls.length === 0) return [];
  const latestCycle = balls[balls.length - 1].cycle;
  return balls.filter((b) => b.cycle === latestCycle);
}

export function computeInningsTotals(balls: BallEvent[]): {
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
} {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  for (const b of balls) {
    runs += b.totalRuns;
    if (b.isWicket) wickets += 1;
    if (b.isLegal) legalBalls += 1;
  }
  return {
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calcRunRate(runs, legalBalls),
  };
}

export function computeScoreboard(match: MatchConfig, allBalls: BallEvent[]) {
  const cycleBalls = getCycleBalls(allBalls);
  const currentCycle = cycleBalls.length > 0 ? cycleBalls[cycleBalls.length - 1].cycle : 1;
  const inn1Balls = cycleBalls.filter((b) => b.innings === 1);
  const inn2Balls = cycleBalls.filter((b) => b.innings === 2);

  const inn1Totals = computeInningsTotals(inn1Balls);
  const inn2Totals = inn2Balls.length > 0 ? computeInningsTotals(inn2Balls) : null;

  const isInnings2 = inn2Balls.length > 0 || inn1Totals.legalBalls >= match.oversPerInnings * 6 || inn1Totals.wickets >= 10;
  const activeInnings: 1 | 2 = isInnings2 ? 2 : 1;
  const activeBalls = activeInnings === 1 ? inn1Balls : inn2Balls;
  const activeTotals = activeInnings === 1 ? inn1Totals : (inn2Totals ?? { runs: 0, wickets: 0, legalBalls: 0, overs: '0.0', runRate: 0 });

  const batting = activeInnings === 1 ? match.teamA : match.teamB;
  const bowling = activeInnings === 1 ? match.teamB : match.teamA;

  const maxLegalBalls = match.oversPerInnings * 6;
  const target = activeInnings === 2 ? inn1Totals.runs + 1 : null;
  const ballsRemaining = Math.max(0, maxLegalBalls - activeTotals.legalBalls);
  const runsNeeded = target !== null ? Math.max(0, target - activeTotals.runs) : null;
  const requiredRunRate = target !== null && ballsRemaining > 0
    ? calcRunRate(runsNeeded ?? 0, ballsRemaining)
    : null;

  const currentOverNumber = Math.min(match.oversPerInnings, Math.floor(activeTotals.legalBalls / 6) + 1);
  const currentOverBalls = activeBalls.filter((b) => b.over === currentOverNumber);

  // Next unlocked over for predictions
  const nextPredictableOver = activeBalls.some((b) => b.over === currentOverNumber)
    ? currentOverNumber + 1
    : currentOverNumber;

  let statusText = `${batting.shortName} batting · Innings ${activeInnings} of 2`;
  if (activeInnings === 2 && target !== null) {
    if (activeTotals.runs >= target) {
      statusText = `${match.teamB.shortName} won by ${10 - activeTotals.wickets} wicket${10 - activeTotals.wickets === 1 ? '' : 's'}`;
    } else if (activeTotals.legalBalls >= maxLegalBalls || activeTotals.wickets >= 10) {
      if (activeTotals.runs === inn1Totals.runs) {
        statusText = 'Match tied';
      } else {
        const margin = inn1Totals.runs - activeTotals.runs;
        statusText = `${match.teamA.shortName} won by ${margin} run${margin === 1 ? '' : 's'}`;
      }
    } else {
      statusText = `${match.teamB.shortName} need ${runsNeeded} from ${ballsRemaining} ball${ballsRemaining === 1 ? '' : 's'}`;
    }
  } else if (cycleBalls.length === 0) {
    statusText = 'Waiting for opening delivery';
  }

  return {
    matchId: match.id,
    title: match.title,
    series: match.series,
    format: match.format,
    venue: match.venue,
    oversPerInnings: match.oversPerInnings,
    innings: activeInnings,
    battingTeam: batting.name,
    battingShort: batting.shortName,
    battingColor: batting.color,
    bowlingTeam: bowling.name,
    bowlingShort: bowling.shortName,
    runs: activeTotals.runs,
    wickets: activeTotals.wickets,
    legalBalls: activeTotals.legalBalls,
    overs: activeTotals.overs,
    runRate: activeTotals.runRate,
    target,
    requiredRunRate,
    runsNeeded,
    ballsRemaining,
    currentOverNumber,
    nextPredictableOver,
    innings1: {
      team: match.teamA.name,
      short: match.teamA.shortName,
      ...inn1Totals,
    },
    innings2: inn2Totals
      ? {
          team: match.teamB.name,
          short: match.teamB.shortName,
          ...inn2Totals,
        }
      : null,
    currentOverBalls,
    lastBall: cycleBalls.length > 0 ? cycleBalls[cycleBalls.length - 1] : null,
    statusText,
    cycle: currentCycle,
    totalBallsInCycle: cycleBalls.length,
    totalBallsStored: allBalls.length,
  };
}

function buildInningsScorecard(
  innings: 1 | 2,
  batting: TeamInfo,
  bowling: TeamInfo,
  balls: BallEvent[],
): InningsScorecard {
  const totals = computeInningsTotals(balls);
  const batterMap = new Map<string, BatterStat>();
  const bowlerMap = new Map<string, BowlerStat>();
  const overMap = new Map<number, BallEvent[]>();
  const fallOfWickets: FallOfWicket[] = [];

  const extras = { total: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0 };

  const ensureBatter = (name: string) => {
    let b = batterMap.get(name);
    if (!b) {
      b = { name, runs: 0, balls: 0, fours: 0, sixes: 0, strikeRate: 0, isOut: false, dismissal: 'not out' };
      batterMap.set(name, b);
    }
    return b;
  };

  const ensureBowler = (name: string) => {
    let bw = bowlerMap.get(name);
    if (!bw) {
      bw = { name, legalBalls: 0, overs: '0.0', runsConceded: 0, wickets: 0, wides: 0, noBalls: 0, economy: 0 };
      bowlerMap.set(name, bw);
    }
    return bw;
  };

  let runningRuns = 0;
  let runningWickets = 0;
  let runningLegal = 0;

  for (const ball of balls) {
    runningRuns += ball.totalRuns;
    if (ball.isLegal) runningLegal += 1;

    const bat = ensureBatter(ball.batter);
    ensureBatter(ball.nonStriker);
    if (ball.extraType !== 'wide') {
      bat.balls += 1;
    }
    bat.runs += ball.runsBat;
    if (ball.runsBat === 4) bat.fours += 1;
    if (ball.runsBat === 6) bat.sixes += 1;
    bat.strikeRate = calcStrikeRate(bat.runs, bat.balls);

    const bw = ensureBowler(ball.bowler);
    if (ball.isLegal) bw.legalBalls += 1;
    if (ball.extraType === 'wide') {
      extras.wides += ball.runsExtra;
      extras.total += ball.runsExtra;
      bw.wides += 1;
      bw.runsConceded += ball.runsExtra;
    } else if (ball.extraType === 'no_ball') {
      extras.noBalls += ball.runsExtra;
      extras.total += ball.runsExtra;
      bw.noBalls += 1;
      bw.runsConceded += ball.runsExtra + ball.runsBat;
    } else if (ball.extraType === 'bye') {
      extras.byes += ball.runsExtra;
      extras.total += ball.runsExtra;
    } else if (ball.extraType === 'leg_bye') {
      extras.legByes += ball.runsExtra;
      extras.total += ball.runsExtra;
    } else {
      bw.runsConceded += ball.runsBat;
    }

    if (ball.isWicket) {
      runningWickets += 1;
      const outName = ball.dismissedBatter || ball.batter;
      const outBat = ensureBatter(outName);
      outBat.isOut = true;
      outBat.dismissal = `${ball.wicketType || 'out'} b ${ball.bowler}`;
      if (ball.wicketType !== 'run out') {
        bw.wickets += 1;
      }
      fallOfWickets.push({
        wicketNumber: runningWickets,
        score: runningRuns,
        overs: formatOvers(runningLegal),
        batter: outName,
      });
    }

    bw.overs = formatOvers(bw.legalBalls);
    bw.economy = calcEconomy(bw.runsConceded, bw.legalBalls);

    const overList = overMap.get(ball.over) ?? [];
    overList.push(ball);
    overMap.set(ball.over, overList);
  }

  const overSummaries: OverSummary[] = Array.from(overMap.entries())
    .sort(([a], [b]) => a - b)
    .map(([over, overBalls]) => {
      const runs = overBalls.reduce((sum, b) => sum + b.totalRuns, 0);
      const wickets = overBalls.filter((b) => b.isWicket).length;
      const legalBalls = overBalls.filter((b) => b.isLegal).length;
      return {
        innings,
        over,
        runs,
        wickets,
        legalBalls,
        completed: legalBalls >= 6,
        bucket: getRunBucket(runs),
        balls: overBalls.map((b) => ({
          seq: b.seq,
          label: buildBallOutcomeLabel(b),
          isWicket: b.isWicket,
          runsBat: b.runsBat,
          extraType: b.extraType,
        })),
      };
    });

  return {
    innings,
    battingTeam: batting.name,
    battingShort: batting.shortName,
    bowlingTeam: bowling.name,
    bowlingShort: bowling.shortName,
    ...totals,
    extras,
    batters: Array.from(batterMap.values()),
    bowlers: Array.from(bowlerMap.values()),
    fallOfWickets,
    overSummaries,
  };
}

export function computeFullScorecard(match: MatchConfig, allBalls: BallEvent[]): FullScorecard {
  const cycleBalls = getCycleBalls(allBalls);
  const inn1Balls = cycleBalls.filter((b) => b.innings === 1);
  const inn2Balls = cycleBalls.filter((b) => b.innings === 2);
  const board = computeScoreboard(match, allBalls);

  const innings: InningsScorecard[] = [
    buildInningsScorecard(1, match.teamA, match.teamB, inn1Balls),
  ];
  if (inn2Balls.length > 0) {
    innings.push(buildInningsScorecard(2, match.teamB, match.teamA, inn2Balls));
  }

  return {
    matchId: match.id,
    title: match.title,
    venue: match.venue,
    series: match.series,
    statusText: board.statusText,
    updatedAt: new Date().toISOString(),
    cycle: board.cycle,
    innings,
  };
}

export function buildMatchFactContext(match: MatchConfig, allBalls: BallEvent[]): string {
  const board = computeScoreboard(match, allBalls);
  const scorecard = computeFullScorecard(match, allBalls);
  const lines: string[] = [
    `Match: ${match.title} (${match.series}, ${match.format})`,
    `Venue: ${match.venue}`,
    `Overs per innings: ${match.oversPerInnings}`,
    `Status: ${board.statusText}`,
    `Current Innings: ${board.innings} (${board.battingTeam} vs ${board.bowlingTeam})`,
    `Current Score: ${board.runs}/${board.wickets} in ${board.overs} overs (Run Rate: ${board.runRate.toFixed(2)})`,
  ];
  if (board.target !== null) {
    lines.push(`Target: ${board.target}, Needed: ${board.runsNeeded} off ${board.ballsRemaining} legal balls (Required RR: ${board.requiredRunRate?.toFixed(2) ?? '0.00'})`);
  }
  for (const inn of scorecard.innings) {
    lines.push(`\nInnings ${inn.innings}: ${inn.battingTeam} ${inn.runs}/${inn.wickets} (${inn.overs} ov, RR ${inn.runRate.toFixed(2)})`);
    lines.push(`Extras: ${inn.extras.total} (wd ${inn.extras.wides}, nb ${inn.extras.noBalls}, b ${inn.extras.byes}, lb ${inn.extras.legByes})`);
    if (inn.batters.length > 0) {
      lines.push(`Batters: ${inn.batters.map((b) => `${b.name} ${b.runs}(${b.balls}, 4s:${b.fours}, 6s:${b.sixes}, SR:${b.strikeRate}, ${b.dismissal})`).join('; ')}`);
    }
    if (inn.bowlers.length > 0) {
      lines.push(`Bowlers: ${inn.bowlers.map((bw) => `${bw.name} ${bw.overs}-${bw.runsConceded}-${bw.wickets} (Econ:${bw.economy})`).join('; ')}`);
    }
    if (inn.overSummaries.length > 0) {
      lines.push(`Overs: ${inn.overSummaries.map((o) => `Ov ${o.over}: ${o.runs}r/${o.wickets}w (${o.bucket})`).join(', ')}`);
    }
  }
  const recent = getCycleBalls(allBalls).slice(-12);
  if (recent.length > 0) {
    lines.push(`\nRecent balls:`);
    for (const b of recent) {
      lines.push(`- Inn ${b.innings} Ov ${b.overLabel}: ${b.batter} vs ${b.bowler} -> ${buildBallOutcomeLabel(b)} (${b.totalRuns} run${b.totalRuns === 1 ? '' : 's'})`);
    }
  }
  return lines.join('\n');
}

export function buildComputedInningsSummary(match: MatchConfig, allBalls: BallEvent[], inningsNumber?: 1 | 2): InningsSummaryResponse {
  const scorecard = computeFullScorecard(match, allBalls);
  const inn = inningsNumber
    ? scorecard.innings.find((i) => i.innings === inningsNumber) ?? scorecard.innings[scorecard.innings.length - 1]
    : scorecard.innings[scorecard.innings.length - 1];

  const topBatter = [...inn.batters].sort((a, b) => b.runs - a.runs)[0];
  const topBowler = [...inn.bowlers].sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded)[0];
  const biggestOver = [...inn.overSummaries].sort((a, b) => b.runs - a.runs)[0];
  const totalFours = inn.batters.reduce((s, b) => s + b.fours, 0);
  const totalSixes = inn.batters.reduce((s, b) => s + b.sixes, 0);

  const summary = inn.legalBalls === 0 && inn.runs === 0
    ? `${inn.battingTeam} are yet to face a legal delivery in Innings ${inn.innings}.`
    : `${inn.battingTeam} posted ${inn.runs}/${inn.wickets} in ${inn.overs} overs at a run rate of ${inn.runRate.toFixed(2)}, hitting ${totalFours} fours and ${totalSixes} sixes with ${inn.extras.total} extras.`;

  const highlights: string[] = [
    topBatter
      ? `Top scorer: ${topBatter.name} with ${topBatter.runs} off ${topBatter.balls} balls (SR ${topBatter.strikeRate}).`
      : 'No batter statistics recorded yet.',
    topBowler
      ? `Leading bowler: ${topBowler.name} with ${topBowler.wickets}/${topBowler.runsConceded} in ${topBowler.overs} overs.`
      : 'No bowler statistics recorded yet.',
    biggestOver
      ? `Most productive over: Over ${biggestOver.over} yielded ${biggestOver.runs} runs and ${biggestOver.wickets} wicket${biggestOver.wickets === 1 ? '' : 's'}.`
      : `Current extras total stands at ${inn.extras.total}.`,
  ];

  return {
    matchId: match.id,
    innings: inn.innings,
    battingTeam: inn.battingTeam,
    summary,
    highlights,
    generatedAt: new Date().toISOString(),
    source: 'computed',
  };
}

export function answerMatchQuestionFromData(match: MatchConfig, allBalls: BallEvent[], question: string): string {
  const q = question.toLowerCase().trim();
  const board = computeScoreboard(match, allBalls);
  const scorecard = computeFullScorecard(match, allBalls);
  const activeInn = scorecard.innings[scorecard.innings.length - 1];

  // Refuse clearly out-of-scope questions (future predictions, unrelated trivia, weather, toss, salaries, pitch report, umpires)
  const unanswerablePatterns = [
    /weather|rain|temperature|humidity|wind/,
    /who will win|predict|guarantee|bet|odds/,
    /salary|price|ticket|net worth|age|birthday|wife|husband/,
    /umpire|referee|coach|captain|toss|sponsor|tv channel|broadcast/,
    /world cup|ipl|ashes|other match|yesterday|tomorrow|next match|history|head to head/,
    /capital of|president|recipe|poem|joke|code|math/,
  ];
  if (unanswerablePatterns.some((re) => re.test(q))) {
    return "I don't have that information in the stored match data for Krikbuzz Live, so I can't answer it.";
  }

  if (/(score|total|runs|wickets|overs)/.test(q) && /(current|now|latest|score|much|many)/.test(q)) {
    const targetPart = board.target !== null
      ? ` Target is ${board.target} (${board.runsNeeded} needed from ${board.ballsRemaining} legal balls).`
      : '';
    return `${board.battingTeam} are ${board.runs}/${board.wickets} in ${board.overs} overs (run rate ${board.runRate.toFixed(2)}) in Innings ${board.innings}.${targetPart}`;
  }

  if (/run rate|rr|economy/.test(q)) {
    return `The current run rate for ${board.battingTeam} is ${board.runRate.toFixed(2)}${board.requiredRunRate !== null ? `, and the required run rate is ${board.requiredRunRate.toFixed(2)}` : ''}.`;
  }

  if (/target|need|required|chase/.test(q)) {
    if (board.target === null) {
      return `No target has been set yet because Innings 1 is still in progress (${board.battingTeam} ${board.runs}/${board.wickets} in ${board.overs} overs).`;
    }
    return `The target is ${board.target}. ${board.battingTeam} need ${board.runsNeeded} run${board.runsNeeded === 1 ? '' : 's'} from ${board.ballsRemaining} legal ball${board.ballsRemaining === 1 ? '' : 's'}.`;
  }

  if (/six|6s|four|4s|boundar/.test(q)) {
    const fours = activeInn.batters.reduce((s, b) => s + b.fours, 0);
    const sixes = activeInn.batters.reduce((s, b) => s + b.sixes, 0);
    return `In Innings ${activeInn.innings} (${activeInn.battingTeam}), there have been ${fours} four${fours === 1 ? '' : 's'} and ${sixes} six${sixes === 1 ? '' : 'es'}.`;
  }

  if (/extra|wide|no.?ball|bye/.test(q)) {
    const ex = activeInn.extras;
    return `Extras in Innings ${activeInn.innings}: ${ex.total} total (wides: ${ex.wides}, no-balls: ${ex.noBalls}, byes: ${ex.byes}, leg-byes: ${ex.legByes}).`;
  }

  if (/top|highest|best|leading/.test(q) && /bat|scor|run/.test(q)) {
    const top = [...activeInn.batters].sort((a, b) => b.runs - a.runs)[0];
    if (!top) return 'No batting records are available yet in the stored match data.';
    return `${top.name} is the leading scorer in Innings ${activeInn.innings} with ${top.runs} runs off ${top.balls} balls (SR ${top.strikeRate}).`;
  }

  if (/top|best|leading|most/.test(q) && /bowl|wicket/.test(q)) {
    const top = [...activeInn.bowlers].sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded)[0];
    if (!top) return 'No bowling records are available yet in the stored match data.';
    return `${top.name} leads the bowling in Innings ${activeInn.innings} with ${top.wickets} wicket${top.wickets === 1 ? '' : 's'} for ${top.runsConceded} runs in ${top.overs} overs.`;
  }

  if (/last ball|previous ball|latest ball|recent/.test(q)) {
    const b = board.lastBall;
    if (!b) return 'No deliveries have been bowled yet in the current cycle.';
    return `Latest delivery (${b.overLabel}, Innings ${b.innings}): ${b.commentary} Score is now ${b.inningsRuns}/${b.inningsWickets}.`;
  }

  if (/venue|where|stadium|ground/.test(q)) {
    return `${match.title} is being played at ${match.venue}.`;
  }

  if (/who.*playing|teams|match/.test(q)) {
    return `The match is ${match.title} (${match.teamA.name} vs ${match.teamB.name}) at ${match.venue}. Current status: ${board.statusText}.`;
  }

  return "I can only answer questions supported by the stored match data (score, wickets, overs, run rate, target, boundaries, extras, batters, bowlers, last ball, and venue). I don't have enough data to answer that specific question.";
}
