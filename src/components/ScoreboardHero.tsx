import { Pause, Play, RefreshCw, StepForward } from 'lucide-react';
import { type BallEvent, buildBallOutcomeLabel } from '../shared/cricket.ts';

export interface ScoreboardViewData {
  matchId: string;
  title: string;
  series: string;
  format: string;
  venue: string;
  oversPerInnings: number;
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
  innings1: {
    team: string;
    short: string;
    runs: number;
    wickets: number;
    overs: string;
    runRate: number;
  };
  innings2: {
    team: string;
    short: string;
    runs: number;
    wickets: number;
    overs: string;
    runRate: number;
  } | null;
  currentOverBalls: BallEvent[];
  lastBall: BallEvent | null;
  statusText: string;
  cycle: number;
}

export type WsStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';

interface ScoreboardHeroProps {
  scoreboard: ScoreboardViewData | null;
  wsStatus: WsStatus;
  loading: boolean;
  isAdmin: boolean;
  simulatorRunning: boolean;
  onSimulateAction: (action: 'start' | 'stop' | 'step') => void;
  onReconnect: () => void;
  simBusy: boolean;
}

function outcomeStyle(ball: BallEvent): string {
  if (ball.isWicket) return 'bg-[#C8282E] text-white';
  if (ball.runsBat === 6) return 'bg-[#D97706] text-[#0D2119]';
  if (ball.runsBat === 4) return 'bg-[#10B981] text-[#0D2119]';
  if (!ball.isLegal) return 'bg-[#334E42] text-[#E6ECE9]';
  if (ball.totalRuns === 0) return 'bg-[#1D352B] text-[#B8C7C0]';
  return 'bg-[#28473A] text-white';
}

export function ScoreboardHero({
  scoreboard,
  wsStatus,
  loading,
  isAdmin,
  simulatorRunning,
  onSimulateAction,
  onReconnect,
  simBusy,
}: ScoreboardHeroProps) {
  if (loading && !scoreboard) {
    return (
      <section
        aria-label="Live scoreboard loading"
        className="rounded-2xl bg-[#0D2119] text-white p-5 sm:p-7"
      >
        <div className="h-4 w-48 bg-white/10 rounded animate-pulse" />
        <div className="mt-4 h-14 w-56 bg-white/10 rounded animate-pulse" />
        <div className="mt-4 h-4 w-72 bg-white/10 rounded animate-pulse" />
      </section>
    );
  }

  if (!scoreboard) {
    return (
      <section className="rounded-2xl bg-[#0D2119] text-white p-6">
        <p className="text-base font-semibold">Unable to load live match data.</p>
        <button
          type="button"
          onClick={onReconnect}
          className="mt-4 inline-flex items-center gap-2 min-h-[44px] rounded-lg bg-[#0B6B46] px-4 py-2 text-sm font-medium text-white hover:bg-[#0e8255]"
        >
          <RefreshCw className="w-4 h-4" />
          Retry connection
        </button>
      </section>
    );
  }

  const connectionText =
    wsStatus === 'connected'
      ? 'Live feed connected'
      : wsStatus === 'connecting'
        ? 'Connecting'
        : wsStatus === 'reconnecting'
          ? 'Reconnecting'
          : 'Offline';

  return (
    <section
      aria-label="Live cricket scoreboard"
      className="rounded-2xl bg-[#0D2119] text-white p-5 sm:p-7 overflow-hidden"
    >
      {/* Top metadata line: quiet unboxed text with typographic separators */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#A8BCB3]">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium text-[#D9E6DF]">{scoreboard.series}</span>
          <span aria-hidden="true">·</span>
          <span>{scoreboard.format}</span>
          <span aria-hidden="true">·</span>
          <span>{scoreboard.venue}</span>
        </div>

        <div className="inline-flex items-center gap-2 text-xs text-[#D9E6DF] shrink-0">
          {/* Genuine streaming WebSocket status indicator */}
          <span
            aria-hidden="true"
            className={`w-2 h-2 rounded-full ${
              wsStatus === 'connected'
                ? 'bg-[#34D399]'
                : wsStatus === 'offline'
                  ? 'bg-[#C8282E]'
                  : 'bg-[#F59E0B]'
            }`}
          />
          <span>{connectionText}</span>
          {wsStatus !== 'connected' && (
            <button
              type="button"
              onClick={onReconnect}
              className="ml-1 underline text-[#34D399] hover:text-white min-h-[28px]"
            >
              Reconnect
            </button>
          )}
        </div>
      </div>

      {/* Main score display */}
      <div className="mt-5 flex flex-col sm:flex-row sm:items-end justify-between gap-6">
        <div>
          <p className="text-sm text-[#B8C7C0]">
            {scoreboard.battingTeam} vs {scoreboard.bowlingTeam}
          </p>
          <div className="mt-1 flex items-baseline gap-3">
            <span
              className="font-display text-6xl sm:text-7xl font-bold leading-none tracking-tight tabular-nums"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {scoreboard.runs}/{scoreboard.wickets}
            </span>
            <span className="font-mono text-xl sm:text-2xl text-[#C8D8D0] tabular-nums">
              {scoreboard.overs}
              <span className="text-sm text-[#8CA69A] ml-1">/ {scoreboard.oversPerInnings}.0 ov</span>
            </span>
          </div>
          <p className="mt-2.5 text-sm font-medium text-[#E6ECE9]">{scoreboard.statusText}</p>
        </div>

        {/* Key match figures */}
        <div className="grid grid-cols-3 sm:flex sm:items-end gap-5 sm:gap-7 border-t border-white/10 pt-4 sm:border-t-0 sm:pt-0 shrink-0">
          <div>
            <p className="text-xs text-[#9AB0A6]">Run rate</p>
            <p className="mt-0.5 font-mono text-lg sm:text-xl font-semibold tabular-nums text-white">
              {scoreboard.runRate.toFixed(2)}
            </p>
          </div>
          {scoreboard.innings === 2 && scoreboard.target !== null ? (
            <>
              <div>
                <p className="text-xs text-[#9AB0A6]">Target</p>
                <p className="mt-0.5 font-mono text-lg sm:text-xl font-semibold tabular-nums text-white">
                  {scoreboard.target}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#9AB0A6]">Req RR</p>
                <p className="mt-0.5 font-mono text-lg sm:text-xl font-semibold tabular-nums text-[#FCD34D]">
                  {(scoreboard.requiredRunRate ?? 0).toFixed(2)}
                </p>
              </div>
            </>
          ) : (
            <>
              <div>
                <p className="text-xs text-[#9AB0A6]">Balls left</p>
                <p className="mt-0.5 font-mono text-lg sm:text-xl font-semibold tabular-nums text-white">
                  {scoreboard.ballsRemaining}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#9AB0A6]">Cycle</p>
                <p className="mt-0.5 font-mono text-lg sm:text-xl font-semibold tabular-nums text-white">
                  {scoreboard.cycle}
                </p>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Previous innings summary line when in innings 2 */}
      {scoreboard.innings2 && (
        <div className="mt-4 pt-3 border-t border-white/10 text-xs text-[#B8C7C0] flex flex-wrap items-center gap-x-2">
          <span>{scoreboard.innings1.team}:</span>
          <span className="font-mono text-white tabular-nums">
            {scoreboard.innings1.runs}/{scoreboard.innings1.wickets} ({scoreboard.innings1.overs} ov)
          </span>
          <span aria-hidden="true">·</span>
          <span>{scoreboard.innings2.team}:</span>
          <span className="font-mono text-white tabular-nums">
            {scoreboard.innings2.runs}/{scoreboard.innings2.wickets} ({scoreboard.innings2.overs} ov)
          </span>
        </div>
      )}

      {/* Current over ball-by-ball tape + admin controls */}
      <div className="mt-5 pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 overflow-x-auto pb-1 sm:pb-0">
          <span className="text-xs text-[#9AB0A6] whitespace-nowrap shrink-0">
            Over {scoreboard.currentOverNumber}
          </span>
          <div className="flex items-center gap-1.5" role="list" aria-label="Current over deliveries">
            {scoreboard.currentOverBalls.length === 0 ? (
              <span className="text-xs text-[#7E988C]">Waiting for delivery</span>
            ) : (
              scoreboard.currentOverBalls.map((ball) => (
                <span
                  key={ball.seq}
                  role="listitem"
                  title={`${ball.overLabel}: ${ball.commentary}`}
                  className={`min-w-[34px] h-[34px] px-1.5 rounded-full inline-flex items-center justify-center font-mono text-xs font-semibold tabular-nums shrink-0 ${outcomeStyle(ball)}`}
                >
                  {buildBallOutcomeLabel(ball)}
                </span>
              ))
            )}
          </div>
        </div>

        {isAdmin && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={simBusy}
              onClick={() => onSimulateAction('step')}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg bg-white/10 text-xs font-medium text-white hover:bg-white/20 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <StepForward className="w-3.5 h-3.5" aria-hidden="true" />
              Bowl Next
            </button>
            <button
              type="button"
              disabled={simBusy}
              onClick={() => onSimulateAction(simulatorRunning ? 'stop' : 'start')}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg bg-[#0B6B46] text-xs font-medium text-white hover:bg-[#0e8255] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {simulatorRunning ? (
                <>
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  Pause Sim
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  Resume Sim
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Screen-reader live region announcing each new delivery */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {scoreboard.lastBall
          ? `Over ${scoreboard.lastBall.overLabel}: ${scoreboard.lastBall.commentary} Score ${scoreboard.runs} for ${scoreboard.wickets}.`
          : ''}
      </div>
    </section>
  );
}
