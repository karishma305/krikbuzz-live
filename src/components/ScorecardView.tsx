import { useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import type { FullScorecard } from '../shared/cricket.ts';

interface ScorecardViewProps {
  scorecard: FullScorecard | null;
  loading: boolean;
  isOfflineSnapshot: boolean;
  onRefresh: () => void;
}

export function ScorecardView({
  scorecard,
  loading,
  isOfflineSnapshot,
  onRefresh,
}: ScorecardViewProps) {
  const [selectedInnings, setSelectedInnings] = useState<1 | 2>(1);

  if (loading && !scorecard) {
    return (
      <section className="rounded-2xl bg-white border border-[#E2E8E4] p-6 space-y-4">
        <div className="h-5 w-40 bg-[#EDF1EE] rounded animate-pulse" />
        <div className="h-32 w-full bg-[#EDF1EE] rounded animate-pulse" />
      </section>
    );
  }

  if (!scorecard || scorecard.innings.length === 0) {
    return (
      <section className="rounded-2xl bg-white border border-[#E2E8E4] p-8 text-center">
        <p className="text-sm font-semibold text-[#0F1B16]">Scorecard not available yet</p>
        <p className="mt-1 text-xs text-[#4E6158]">
          Once deliveries are recorded, batting, bowling, and over summaries appear here and save offline.
        </p>
        <button
          type="button"
          onClick={onRefresh}
          className="mt-4 inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-[#0B6B46] text-xs font-medium text-white hover:bg-[#09593a]"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Load Scorecard
        </button>
      </section>
    );
  }

  const activeInn =
    scorecard.innings.find((i) => i.innings === selectedInnings) ??
    scorecard.innings[scorecard.innings.length - 1];

  return (
    <section aria-label="Full match scorecard" className="space-y-5">
      {isOfflineSnapshot && (
        <div
          role="status"
          className="rounded-xl border border-[#F2D19A] bg-[#FEF8EC] px-4 py-3 text-xs text-[#92400E] flex items-center gap-2.5"
        >
          <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            Viewing cached offline scorecard saved at{' '}
            {new Date(scorecard.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.
          </span>
        </div>
      )}

      <div className="rounded-2xl bg-white border border-[#E2E8E4] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#EDF1EE] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#0F1B16]">Full Scorecard</h2>
            <p className="text-xs text-[#4E6158] mt-0.5">
              {scorecard.statusText} · Saved automatically for offline viewing
            </p>
          </div>
          <div className="flex items-center gap-2">
            {scorecard.innings.length > 1 && (
              <div className="flex items-center gap-1 p-1 bg-[#F1F4F2] rounded-lg" role="tablist">
                {scorecard.innings.map((inn) => (
                  <button
                    key={inn.innings}
                    type="button"
                    role="tab"
                    aria-selected={activeInn.innings === inn.innings}
                    onClick={() => setSelectedInnings(inn.innings)}
                    className={`min-h-[36px] px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      activeInn.innings === inn.innings
                        ? 'bg-white text-[#0F1B16] shadow-xs'
                        : 'text-[#4E6158] hover:text-[#0F1B16]'
                    }`}
                  >
                    {inn.battingShort}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={onRefresh}
              aria-label="Refresh scorecard"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[#D4DDD8] text-[#4E6158] hover:bg-[#F6F8F7] hover:text-[#0F1B16]"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Batting table */}
        <div className="px-5 py-3 bg-[#F9FBFA] border-b border-[#EDF1EE] flex items-baseline justify-between gap-4">
          <span className="text-sm font-semibold text-[#0F1B16]">{activeInn.battingTeam}</span>
          <span className="font-mono text-sm font-semibold text-[#0F1B16] tabular-nums">
            {activeInn.runs}/{activeInn.wickets} ({activeInn.overs} ov · RR {activeInn.runRate.toFixed(2)})
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-[#EDF1EE] text-xs font-medium text-[#4E6158]">
                <th className="py-2.5 pl-5 pr-3">Batter</th>
                <th className="py-2.5 px-2 text-right">R</th>
                <th className="py-2.5 px-2 text-right">B</th>
                <th className="py-2.5 px-2 text-right">4s</th>
                <th className="py-2.5 px-2 text-right">6s</th>
                <th className="py-2.5 pl-2 pr-5 text-right">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF1EE]">
              {activeInn.batters.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-6 text-center text-xs text-[#4E6158]">
                    No batters recorded yet.
                  </td>
                </tr>
              ) : (
                activeInn.batters.map((bat) => (
                  <tr key={bat.name} className="hover:bg-[#FAFBFB]">
                    <td className="py-3 pl-5 pr-3">
                      <p className="font-medium text-[#0F1B16] whitespace-nowrap">{bat.name}</p>
                      <p className="text-xs text-[#4E6158]">{bat.dismissal}</p>
                    </td>
                    <td className="py-3 px-2 text-right font-mono font-semibold text-[#0F1B16] tabular-nums">{bat.runs}</td>
                    <td className="py-3 px-2 text-right font-mono text-[#4E6158] tabular-nums">{bat.balls}</td>
                    <td className="py-3 px-2 text-right font-mono text-[#4E6158] tabular-nums">{bat.fours}</td>
                    <td className="py-3 px-2 text-right font-mono text-[#4E6158] tabular-nums">{bat.sixes}</td>
                    <td className="py-3 pl-2 pr-5 text-right font-mono text-[#4E6158] tabular-nums">{bat.strikeRate.toFixed(1)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-3 border-t border-[#EDF1EE] flex flex-wrap items-center justify-between gap-2 text-xs text-[#4E6158]">
          <span>
            Extras: <strong className="text-[#0F1B16] font-mono tabular-nums">{activeInn.extras.total}</strong> (wd {activeInn.extras.wides}, nb {activeInn.extras.noBalls}, b {activeInn.extras.byes}, lb {activeInn.extras.legByes})
          </span>
          {activeInn.fallOfWickets.length > 0 && (
            <span className="truncate">
              FoW: {activeInn.fallOfWickets.map((f) => `${f.wicketNumber}-${f.score} (${f.overs})`).join(', ')}
            </span>
          )}
        </div>

        {/* Bowling table */}
        <div className="px-5 py-3 bg-[#F9FBFA] border-y border-[#EDF1EE]">
          <span className="text-sm font-semibold text-[#0F1B16]">Bowling · {activeInn.bowlingTeam}</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-[#EDF1EE] text-xs font-medium text-[#4E6158]">
                <th className="py-2.5 pl-5 pr-3">Bowler</th>
                <th className="py-2.5 px-2 text-right">O</th>
                <th className="py-2.5 px-2 text-right">R</th>
                <th className="py-2.5 px-2 text-right">W</th>
                <th className="py-2.5 px-2 text-right">Wd</th>
                <th className="py-2.5 pl-2 pr-5 text-right">Econ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF1EE]">
              {activeInn.bowlers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-6 text-center text-xs text-[#4E6158]">
                    No bowlers recorded yet.
                  </td>
                </tr>
              ) : (
                activeInn.bowlers.map((bw) => (
                  <tr key={bw.name} className="hover:bg-[#FAFBFB]">
                    <td className="py-3 pl-5 pr-3 font-medium text-[#0F1B16] whitespace-nowrap">{bw.name}</td>
                    <td className="py-3 px-2 text-right font-mono text-[#4E6158] tabular-nums">{bw.overs}</td>
                    <td className="py-3 px-2 text-right font-mono text-[#4E6158] tabular-nums">{bw.runsConceded}</td>
                    <td className="py-3 px-2 text-right font-mono font-semibold text-[#0F1B16] tabular-nums">{bw.wickets}</td>
                    <td className="py-3 px-2 text-right font-mono text-[#4E6158] tabular-nums">{bw.wides}</td>
                    <td className="py-3 pl-2 pr-5 text-right font-mono text-[#4E6158] tabular-nums">{bw.economy.toFixed(2)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Over-by-over breakdown */}
      {activeInn.overSummaries.length > 0 && (
        <div className="rounded-2xl bg-white border border-[#E2E8E4] p-5">
          <h3 className="text-sm font-semibold text-[#0F1B16]">Over-by-Over Runs</h3>
          <div className="mt-3 divide-y divide-[#EDF1EE]">
            {activeInn.overSummaries.map((ov) => (
              <div key={`${ov.innings}-${ov.over}`} className="py-2.5 flex items-center justify-between gap-4 text-sm">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono text-xs font-semibold text-[#4E6158] tabular-nums w-12 shrink-0">
                    Ov {ov.over}
                  </span>
                  <div className="flex items-center gap-1 overflow-x-auto">
                    {ov.balls.map((b) => (
                      <span
                        key={b.seq}
                        className={`min-w-[26px] h-6 px-1 rounded inline-flex items-center justify-center font-mono text-[11px] font-semibold tabular-nums ${
                          b.isWicket
                            ? 'bg-[#C8282E] text-white'
                            : b.runsBat >= 4
                              ? 'bg-[#0B6B46] text-white'
                              : 'bg-[#F1F4F2] text-[#0F1B16]'
                        }`}
                      >
                        {b.label}
                      </span>
                    ))}
                  </div>
                </div>
                <span className="font-mono text-xs font-semibold text-[#0F1B16] tabular-nums shrink-0">
                  {ov.runs}r · {ov.bucket}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
