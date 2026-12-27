import { useState } from 'react';
import { Lock } from 'lucide-react';
import {
  type LeaderboardEntry,
  type PredictionBucket,
  type PredictionRecord,
  type PublicUser,
  PREDICTION_BUCKETS,
} from '../shared/cricket.ts';
import type { ScoreboardViewData } from './ScoreboardHero.tsx';

interface PredictPanelProps {
  scoreboard: ScoreboardViewData | null;
  user: PublicUser | null;
  token: string | null;
  matchId: string;
  myPredictions: PredictionRecord[];
  leaderboard: LeaderboardEntry[];
  onRequireAuth: () => void;
  onPredictionPlaced: (prediction: PredictionRecord, leaderboard: LeaderboardEntry[]) => void;
}

export function PredictPanel({
  scoreboard,
  user,
  token,
  matchId,
  myPredictions,
  leaderboard,
  onRequireAuth,
  onPredictionPlaced,
}: PredictPanelProps) {
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket>('6-10');
  const [selectedOverOverride, setSelectedOverOverride] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const innings = scoreboard?.innings ?? 1;
  const maxOvers = scoreboard?.oversPerInnings ?? 6;
  const minUnlockedOver = scoreboard?.nextPredictableOver ?? 1;
  const overLockedAll = minUnlockedOver > maxOvers;

  const targetOver =
    selectedOverOverride !== null && selectedOverOverride >= minUnlockedOver && selectedOverOverride <= maxOvers
      ? selectedOverOverride
      : Math.min(maxOvers, minUnlockedOver);

  const existingForTarget = scoreboard
    ? myPredictions.find(
        (p) =>
          p.cycle === scoreboard.cycle &&
          p.innings === innings &&
          p.over === targetOver,
      )
    : undefined;

  const handleSubmit = async () => {
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}/predictions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          innings,
          over: targetOver,
          bucket: selectedBucket,
        }),
      });
      const data = (await res.json()) as {
        prediction?: PredictionRecord;
        leaderboard?: LeaderboardEntry[];
        error?: string;
      };
      if (!res.ok || !data.prediction) {
        setFeedback({ kind: 'err', text: data.error || 'Could not place prediction.' });
        return;
      }
      onPredictionPlaced(data.prediction, data.leaderboard ?? leaderboard);
      setFeedback({
        kind: 'ok',
        text: `Locked in "${selectedBucket}" runs for Innings ${innings}, Over ${targetOver}.`,
      });
    } catch {
      setFeedback({ kind: 'err', text: 'Network error. Please try again.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <section aria-label="Over prediction" className="rounded-2xl bg-white border border-[#E2E8E4] p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-[#0F1B16]">Predict Runs in Over</h2>
          <span className="text-xs text-[#4E6158]">10 pts exact · 3 pts adjacent</span>
        </div>

        <p className="mt-1 text-xs text-[#4E6158]">
          One prediction per over. Overs lock automatically as soon as the first ball is bowled.
        </p>

        {/* Over selector */}
        <div className="mt-4">
          <p className="text-xs font-medium text-[#4E6158] mb-2">
            Innings {innings} · Choose upcoming over
          </p>
          <div className="grid grid-cols-6 gap-2" role="group" aria-label="Select over number">
            {Array.from({ length: maxOvers }, (_, idx) => idx + 1).map((ov) => {
              const locked = ov < minUnlockedOver;
              const picked = scoreboard
                ? myPredictions.some((p) => p.cycle === scoreboard.cycle && p.innings === innings && p.over === ov)
                : false;
              const active = !locked && ov === targetOver;
              return (
                <button
                  key={ov}
                  type="button"
                  disabled={locked}
                  onClick={() => {
                    setSelectedOverOverride(ov);
                    setFeedback(null);
                  }}
                  aria-label={`Over ${ov}${locked ? ' (locked)' : picked ? ' (predicted)' : ''}`}
                  className={`min-h-[44px] rounded-lg font-mono text-sm font-semibold tabular-nums flex items-center justify-center gap-1 transition-colors border ${
                    locked
                      ? 'bg-[#F1F4F2] border-[#E2E8E4] text-[#8FA098] cursor-not-allowed'
                      : active
                        ? 'bg-[#0D2119] border-[#0D2119] text-white'
                        : picked
                          ? 'bg-[#EBF5F0] border-[#0B6B46]/40 text-[#0B6B46]'
                          : 'bg-white border-[#D4DDD8] text-[#0F1B16] hover:border-[#0B6B46]'
                  }`}
                >
                  {locked ? <Lock className="w-3 h-3" aria-hidden="true" /> : null}
                  {ov}
                </button>
              );
            })}
          </div>
        </div>

        {/* Bucket selector */}
        <div className="mt-5">
          <p className="text-xs font-medium text-[#4E6158] mb-2">Runs bucket</p>
          <div className="grid grid-cols-3 gap-2.5" role="radiogroup" aria-label="Runs bucket">
            {PREDICTION_BUCKETS.map((bucket) => {
              const active = selectedBucket === bucket;
              return (
                <button
                  key={bucket}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={overLockedAll || Boolean(existingForTarget)}
                  onClick={() => setSelectedBucket(bucket)}
                  className={`min-h-[52px] rounded-xl border text-center transition-colors disabled:opacity-50 ${
                    active
                      ? 'bg-[#0B6B46] border-[#0B6B46] text-white'
                      : 'bg-white border-[#D4DDD8] text-[#0F1B16] hover:border-[#0B6B46]'
                  }`}
                >
                  <span className="block font-mono text-base font-semibold tabular-nums">{bucket}</span>
                  <span className={`block text-[11px] ${active ? 'text-[#D6EFE4]' : 'text-[#4E6158]'}`}>
                    runs
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {overLockedAll ? (
          <p className="mt-4 text-xs text-[#4E6158]">
            All overs in Innings {innings} have started. Predictions reopen when the next innings begins.
          </p>
        ) : existingForTarget ? (
          <p className="mt-4 rounded-lg bg-[#EBF5F0] border border-[#C6E5D7] px-3.5 py-2.5 text-sm text-[#0B6B46]">
            Your pick for Innings {innings}, Over {targetOver}:{' '}
            <strong className="font-mono">{existingForTarget.bucket}</strong> runs.
          </p>
        ) : (
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSubmit()}
            className="mt-5 w-full min-h-[46px] rounded-lg bg-[#0B6B46] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#09593a] disabled:opacity-60 transition-colors"
          >
            {!user
              ? 'Sign in to Submit Prediction'
              : submitting
                ? 'Saving prediction…'
                : `Lock In Over ${targetOver}: ${selectedBucket} runs`}
          </button>
        )}

        {feedback && (
          <p
            role={feedback.kind === 'err' ? 'alert' : 'status'}
            className={`mt-3 text-sm ${feedback.kind === 'err' ? 'text-[#9B1C22]' : 'text-[#0B6B46]'}`}
          >
            {feedback.text}
          </p>
        )}

        {myPredictions.length > 0 && (
          <div className="mt-5 pt-4 border-t border-[#EDF1EE]">
            <h3 className="text-xs font-semibold text-[#4E6158] mb-2">Your recent picks</h3>
            <ul className="divide-y divide-[#EDF1EE]">
              {myPredictions.slice(0, 5).map((p) => (
                <li key={p.id} className="py-2 flex items-center justify-between text-xs">
                  <span className="text-[#0F1B16]">
                    Inn {p.innings} · Ov {p.over} · Pick <strong className="font-mono">{p.bucket}</strong>
                  </span>
                  <span className="font-mono tabular-nums text-[#4E6158]">
                    {p.scored
                      ? `${p.actualRuns}r (${p.actualBucket}) · +${p.pointsAwarded} pts`
                      : 'Pending'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Live Leaderboard */}
      <section aria-label="Live leaderboard" className="rounded-2xl bg-white border border-[#E2E8E4] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#EDF1EE] flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#0F1B16]">Live Leaderboard</h2>
          <span className="text-xs text-[#4E6158]">Updated each over</span>
        </div>

        {leaderboard.length === 0 ? (
          <div className="px-5 py-8 text-center">
            <p className="text-sm font-medium text-[#0F1B16]">No predictions yet</p>
            <p className="mt-1 text-xs text-[#4E6158]">
              Place a pick above to claim the top spot on the match leaderboard.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-[#EDF1EE] text-xs font-medium text-[#4E6158]">
                  <th className="py-2.5 pl-5 pr-2 w-12">Rank</th>
                  <th className="py-2.5 px-2">Fan</th>
                  <th className="py-2.5 px-2 text-right">Exact</th>
                  <th className="py-2.5 px-2 text-right">Adj</th>
                  <th className="py-2.5 pl-2 pr-5 text-right">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF1EE]">
                {leaderboard.map((entry) => (
                  <tr key={entry.userId} className={entry.userId === user?.id ? 'bg-[#EBF5F0]/50' : ''}>
                    <td className="py-3 pl-5 pr-2 font-mono font-semibold text-[#4E6158] tabular-nums">
                      {entry.rank}
                    </td>
                    <td className="py-3 px-2 font-medium text-[#0F1B16]">{entry.name}</td>
                    <td className="py-3 px-2 text-right font-mono text-[#4E6158] tabular-nums">{entry.exactHits}</td>
                    <td className="py-3 px-2 text-right font-mono text-[#4E6158] tabular-nums">{entry.adjacentHits}</td>
                    <td className="py-3 pl-2 pr-5 text-right font-mono font-semibold text-[#0B6B46] tabular-nums">
                      {entry.points}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
