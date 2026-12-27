import { RefreshCw } from 'lucide-react';
import {
  type BallEvent,
  type InningsSummaryResponse,
  buildBallOutcomeLabel,
} from '../shared/cricket.ts';

interface CommentaryAndSummaryProps {
  balls: BallEvent[];
  summary: InningsSummaryResponse | null;
  summaryLoading: boolean;
  summaryError: string | null;
  onRefreshSummary: () => void;
}

function ballTagClasses(ball: BallEvent): string {
  if (ball.isWicket) return 'bg-[#C8282E] text-white';
  if (ball.runsBat === 6) return 'bg-[#B45309] text-white';
  if (ball.runsBat === 4) return 'bg-[#0B6B46] text-white';
  if (!ball.isLegal) return 'bg-[#E6ECE9] text-[#354A41]';
  return 'bg-[#F1F4F2] text-[#0F1B16]';
}

export function CommentaryAndSummary({
  balls,
  summary,
  summaryLoading,
  summaryError,
  onRefreshSummary,
}: CommentaryAndSummaryProps) {
  const ordered = [...balls].reverse().slice(0, 40);

  return (
    <div className="space-y-6">
      {/* AI Innings Summary with 3 highlights */}
      <section
        aria-label="Innings summary"
        className="rounded-2xl bg-white border border-[#E2E8E4] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#0F1B16]">
              Innings Summary
            </h2>
            <p className="text-xs text-[#4E6158] mt-0.5">
              {summary
                ? `Innings ${summary.innings} · ${summary.battingTeam} · ${summary.source === 'ai' ? 'AI summary' : 'Match data summary'}`
                : 'Key narrative and three highlights from stored ball data'}
            </p>
          </div>
          <button
            type="button"
            disabled={summaryLoading}
            onClick={onRefreshSummary}
            className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-lg border border-[#D4DDD8] bg-white text-xs font-medium text-[#0F1B16] hover:bg-[#F6F8F7] disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${summaryLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            {summaryLoading ? 'Updating…' : 'Refresh Summary'}
          </button>
        </div>

        {summaryError && (
          <p role="alert" className="mt-3 text-sm text-[#9B1C22]">
            {summaryError}
          </p>
        )}

        {summary ? (
          <div className="mt-4">
            <p className="text-sm text-[#0F1B16] leading-relaxed">{summary.summary}</p>
            <ol className="mt-4 space-y-2.5 border-t border-[#EDF1EE] pt-4">
              {summary.highlights.slice(0, 3).map((highlight, idx) => (
                <li key={idx} className="flex items-start gap-3 text-sm text-[#2B3D35]">
                  <span className="font-mono text-xs font-semibold text-[#0B6B46] mt-0.5 tabular-nums shrink-0">
                    0{idx + 1}.
                  </span>
                  <span className="leading-relaxed">{highlight}</span>
                </li>
              ))}
            </ol>
          </div>
        ) : !summaryLoading ? (
          <p className="mt-3 text-sm text-[#4E6158]">
            Select &ldquo;Refresh Summary&rdquo; to generate the innings recap with three highlights.
          </p>
        ) : (
          <div className="mt-4 space-y-2">
            <div className="h-4 w-full bg-[#EDF1EE] rounded animate-pulse" />
            <div className="h-4 w-4/5 bg-[#EDF1EE] rounded animate-pulse" />
          </div>
        )}
      </section>

      {/* Ball-by-ball commentary stream */}
      <section
        aria-label="Ball by ball commentary"
        className="rounded-2xl bg-white border border-[#E2E8E4] overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[#EDF1EE] flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[#0F1B16]">Ball-by-Ball Commentary</h2>
          <span className="text-xs text-[#4E6158] tabular-nums">
            {balls.length} {balls.length === 1 ? 'delivery' : 'deliveries'}
          </span>
        </div>

        {ordered.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-sm font-medium text-[#0F1B16]">Waiting for the first ball</p>
            <p className="mt-1 text-xs text-[#4E6158]">
              Live commentary will stream here as each delivery is bowled.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[#EDF1EE]">
            {ordered.map((ball) => (
              <li key={ball.seq} className="px-5 py-3.5 flex items-start gap-3.5 hover:bg-[#FAFBFB] transition-colors">
                <div className="flex flex-col items-center gap-1 shrink-0 w-12">
                  <span className="font-mono text-xs font-medium text-[#4E6158] tabular-nums">
                    {ball.overLabel}
                  </span>
                  <span
                    className={`min-w-[34px] h-7 px-1.5 rounded-md inline-flex items-center justify-center font-mono text-xs font-semibold tabular-nums ${ballTagClasses(ball)}`}
                  >
                    {buildBallOutcomeLabel(ball)}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-[#0F1B16] leading-relaxed">{ball.commentary}</p>
                  <p className="mt-1 text-xs text-[#4E6158] flex flex-wrap items-center gap-x-2">
                    <span>{ball.bowler} to {ball.batter}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Inn {ball.innings} · {ball.inningsRuns}/{ball.inningsWickets}
                    </span>
                    {ball.commentarySource === 'ai' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#0B6B46]">AI line</span>
                      </>
                    )}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
