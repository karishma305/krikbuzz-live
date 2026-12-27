import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  HelpCircle,
  LogOut,
  MessageSquare,
  Radio,
  Table2,
  Trophy,
  User,
} from 'lucide-react';
import {
  type BallEvent,
  type ChatMessage,
  type FullScorecard,
  type InningsSummaryResponse,
  type LeaderboardEntry,
  type PredictionRecord,
  type PublicUser,
  buildBallOutcomeLabel,
} from './shared/cricket.ts';
import { AuthModal } from './components/AuthModal.tsx';
import { AskMatchPanel } from './components/AskMatchPanel.tsx';
import { ChatPanel } from './components/ChatPanel.tsx';
import { CommentaryAndSummary } from './components/CommentaryAndSummary.tsx';
import { PredictPanel } from './components/PredictPanel.tsx';
import { OfflineIndicator, PWAInstallButton, useOnlineStatus } from './components/PWAInstallButton.tsx';
import { ScoreboardHero, type ScoreboardViewData, type WsStatus } from './components/ScoreboardHero.tsx';
import { ScorecardView } from './components/ScorecardView.tsx';

type TabKey = 'live' | 'scorecard' | 'predict' | 'chat' | 'ask';

const MATCH_ID = 'demo';
const SCORECARD_CACHE_KEY = `krikbuzz_scorecard_${MATCH_ID}`;

interface MatchApiItem {
  id: string;
  scoreboard: ScoreboardViewData;
  simulatorRunning: boolean;
}

export default function App() {
  const isOnline = useOnlineStatus();
  const [activeTab, setActiveTab] = useState<TabKey>('live');

  // Auth held strictly in React state (never persisted in localStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [canClaimAdmin, setCanClaimAdmin] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Match state
  const [scoreboard, setScoreboard] = useState<ScoreboardViewData | null>(null);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [scorecard, setScorecard] = useState<FullScorecard | null>(() => {
    try {
      const saved = localStorage.getItem(SCORECARD_CACHE_KEY);
      return saved ? (JSON.parse(saved) as FullScorecard) : null;
    } catch {
      return null;
    }
  });
  const [isOfflineSnapshot, setIsOfflineSnapshot] = useState(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myPredictions, setMyPredictions] = useState<PredictionRecord[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [summary, setSummary] = useState<InningsSummaryResponse | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const [initialLoading, setInitialLoading] = useState(true);
  const [scorecardLoading, setScorecardLoading] = useState(false);
  const [simulatorRunning, setSimulatorRunning] = useState(true);
  const [simBusy, setSimBusy] = useState(false);
  const [wsStatus, setWsStatus] = useState<WsStatus>('connecting');

  const lastSeqRef = useRef<number>(0);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptsRef = useRef<number>(0);
  const mountedRef = useRef(true);

  const fetchScorecard = useCallback(async () => {
    setScorecardLoading(true);
    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(MATCH_ID)}/scorecard`);
      if (!res.ok) throw new Error('Scorecard unavailable');
      const data = (await res.json()) as FullScorecard;
      if (!mountedRef.current) return;
      setScorecard(data);
      setIsOfflineSnapshot(false);
      // Cache public read-only scorecard for offline PWA viewing
      try {
        localStorage.setItem(SCORECARD_CACHE_KEY, JSON.stringify(data));
      } catch {
        // Ignore storage quota issues
      }
    } catch {
      if (!mountedRef.current) return;
      try {
        const saved = localStorage.getItem(SCORECARD_CACHE_KEY);
        if (saved) {
          setScorecard(JSON.parse(saved) as FullScorecard);
          setIsOfflineSnapshot(true);
        }
      } catch {
        // ignore
      }
    } finally {
      if (mountedRef.current) setScorecardLoading(false);
    }
  }, []);

  const fetchMatchSnapshot = useCallback(async () => {
    try {
      const [matchesRes, ballsRes, lbRes, chatRes, authStatusRes] = await Promise.all([
        fetch('/api/matches'),
        fetch(`/api/matches/${encodeURIComponent(MATCH_ID)}/balls?since=0`),
        fetch(`/api/matches/${encodeURIComponent(MATCH_ID)}/leaderboard`),
        fetch(`/api/matches/${encodeURIComponent(MATCH_ID)}/chat`),
        fetch('/api/auth/status'),
      ]);

      if (!mountedRef.current) return;

      if (matchesRes.ok) {
        const data = (await matchesRes.json()) as { matches: MatchApiItem[] };
        const demo = data.matches.find((m) => m.id === MATCH_ID) ?? data.matches[0];
        if (demo) {
          setScoreboard(demo.scoreboard);
          setSimulatorRunning(demo.simulatorRunning);
        }
      }

      if (ballsRes.ok) {
        const data = (await ballsRes.json()) as { balls: BallEvent[] };
        setBalls(data.balls);
        if (data.balls.length > 0) {
          lastSeqRef.current = Math.max(
            lastSeqRef.current,
            data.balls[data.balls.length - 1].seq,
          );
        }
      }

      if (lbRes.ok) {
        const data = (await lbRes.json()) as { leaderboard: LeaderboardEntry[] };
        setLeaderboard(data.leaderboard);
      }

      if (chatRes.ok) {
        const data = (await chatRes.json()) as { messages: ChatMessage[] };
        setChatMessages(data.messages);
      }

      if (authStatusRes.ok) {
        const data = (await authStatusRes.json()) as { canClaimAdmin: boolean };
        setCanClaimAdmin(Boolean(data.canClaimAdmin));
      }
    } catch {
      // Offline fallback: scorecard already loaded from localStorage if present
      setIsOfflineSnapshot(true);
    } finally {
      if (mountedRef.current) setInitialLoading(false);
    }
  }, []);

  const fetchMyPredictions = useCallback(async (authToken: string) => {
    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(MATCH_ID)}/predictions/me`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as { predictions: PredictionRecord[] };
      if (mountedRef.current) {
        setMyPredictions(data.predictions);
      }
    } catch {
      // ignore transient errors
    }
  }, []);

  const refreshSummary = useCallback(async () => {
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(MATCH_ID)}/summary`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = (await res.json()) as InningsSummaryResponse & { error?: string };
      if (!res.ok || !data.summary) {
        setSummaryError(data.error || 'Could not generate innings summary.');
        return;
      }
      if (mountedRef.current) {
        setSummary(data);
      }
    } catch {
      if (mountedRef.current) {
        setSummaryError('Summary requires a live connection.');
      }
    } finally {
      if (mountedRef.current) setSummaryLoading(false);
    }
  }, []);

  const refreshScoreboardOnly = useCallback(async () => {
    try {
      const res = await fetch('/api/matches');
      if (!res.ok) return;
      const data = (await res.json()) as { matches: MatchApiItem[] };
      const demo = data.matches.find((m) => m.id === MATCH_ID) ?? data.matches[0];
      if (demo && mountedRef.current) {
        setScoreboard(demo.scoreboard);
        setSimulatorRunning(demo.simulatorRunning);
      }
    } catch {
      // ignore
    }
  }, []);

  const connectWebSocket = useCallback(() => {
    if (!mountedRef.current) return;
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    if (!navigator.onLine) {
      setWsStatus('offline');
      return;
    }

    setWsStatus(reconnectAttemptsRef.current > 0 ? 'reconnecting' : 'connecting');
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(MATCH_ID)}&since=${lastSeqRef.current}`;

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      if (!mountedRef.current) return;
      reconnectAttemptsRef.current = 0;
      setWsStatus('connected');
    };

    ws.onmessage = (event) => {
      if (!mountedRef.current) return;
      try {
        const msg = JSON.parse(event.data as string) as
          | BallEvent
          | { type: 'commentary'; seq: number; commentary: string; commentarySource: 'ai' }
          | { type: 'chat'; message: ChatMessage }
          | { type: 'leaderboard'; leaderboard: LeaderboardEntry[] }
          | { type: 'connected' };

        if (msg.type === 'ball') {
          lastSeqRef.current = Math.max(lastSeqRef.current, msg.seq);
          setBalls((prev) => {
            if (prev.some((b) => b.seq === msg.seq)) return prev;
            const next = [...prev, msg];
            return next.slice(-180);
          });
          void refreshScoreboardOnly();
          // Refresh scorecard periodically or on wicket/over completion
          if (msg.isWicket || (msg.isLegal && msg.inningsLegalBalls % 6 === 0)) {
            void fetchScorecard();
            if (token) void fetchMyPredictions(token);
          }
        } else if (msg.type === 'commentary') {
          setBalls((prev) =>
            prev.map((b) =>
              b.seq === msg.seq
                ? { ...b, commentary: msg.commentary, commentarySource: 'ai' }
                : b,
            ),
          );
        } else if (msg.type === 'chat') {
          setChatMessages((prev) => {
            if (prev.some((m) => m.id === msg.message.id)) return prev;
            return [...prev, msg.message].slice(-100);
          });
        } else if (msg.type === 'leaderboard') {
          setLeaderboard(msg.leaderboard);
        }
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onclose = () => {
      if (!mountedRef.current) return;
      if (!navigator.onLine) {
        setWsStatus('offline');
        return;
      }
      setWsStatus('reconnecting');
      const delay = Math.min(8000, 800 * 2 ** reconnectAttemptsRef.current);
      reconnectAttemptsRef.current += 1;
      reconnectTimerRef.current = setTimeout(() => {
        connectWebSocket();
      }, delay);
    };

    ws.onerror = () => {
      // onclose handles reconnect
    };
  }, [fetchMyPredictions, fetchScorecard, refreshScoreboardOnly, token]);

  useEffect(() => {
    mountedRef.current = true;
    void fetchMatchSnapshot().then(() => {
      void fetchScorecard();
      void refreshSummary();
      connectWebSocket();
    });

    return () => {
      mountedRef.current = false;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
    };
  }, [connectWebSocket, fetchMatchSnapshot, fetchScorecard, refreshSummary]);

  useEffect(() => {
    if (isOnline && wsStatus === 'offline') {
      void fetchScorecard();
      connectWebSocket();
    } else if (!isOnline) {
      setWsStatus('offline');
    }
  }, [connectWebSocket, fetchScorecard, isOnline, wsStatus]);

  useEffect(() => {
    if (token) {
      void fetchMyPredictions(token);
    } else {
      setMyPredictions([]);
    }
  }, [fetchMyPredictions, token]);

  const handleSimulateAction = async (action: 'start' | 'stop' | 'step') => {
    if (!token || user?.role !== 'admin') return;
    setSimBusy(true);
    try {
      const res = await fetch(`/api/matches/${encodeURIComponent(MATCH_ID)}/simulate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action }),
      });
      if (res.ok) {
        const data = (await res.json()) as { running?: boolean };
        if (typeof data.running === 'boolean') {
          setSimulatorRunning(data.running);
        }
        await fetchScorecard();
      }
    } finally {
      setSimBusy(false);
    }
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    setMyPredictions([]);
  };

  const currentOverTapeText = useMemo(() => {
    if (!scoreboard || scoreboard.currentOverBalls.length === 0) return '';
    return scoreboard.currentOverBalls.map((b) => buildBallOutcomeLabel(b)).join(' ');
  }, [scoreboard]);

  const desktopNavItems: Array<{ key: TabKey; label: string }> = [
    { key: 'live', label: 'Live' },
    { key: 'scorecard', label: 'Scorecard' },
    { key: 'predict', label: 'Predict' },
    { key: 'chat', label: 'Chat' },
  ];

  const mobileTabItems: Array<{ key: TabKey; label: string; icon: typeof Radio }> = [
    { key: 'live', label: 'Live', icon: Radio },
    { key: 'scorecard', label: 'Card', icon: Table2 },
    { key: 'predict', label: 'Predict', icon: Trophy },
    { key: 'chat', label: 'Chat', icon: MessageSquare },
    { key: 'ask', label: 'Ask', icon: HelpCircle },
  ];

  return (
    <div className="min-h-screen bg-[#F6F8F7] text-[#0F1B16] flex flex-col">
      {/* Three-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 h-[56px] bg-white/95 backdrop-blur-md border-b border-[#E2E8E4]">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('live')}
            className="text-lg font-bold tracking-tight text-[#0D2119] whitespace-nowrap shrink-0"
            style={{ fontFamily: 'var(--font-display)', fontSize: '1.5rem' }}
          >
            Krikbuzz Live
          </button>

          {/* Zone 2: 4 concise single-line nav links on desktop */}
          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6">
            {desktopNavItems.map((item) => {
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  aria-current={active ? 'page' : undefined}
                  className={`min-h-[40px] px-1 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    active
                      ? 'border-[#0B6B46] text-[#0B6B46]'
                      : 'border-transparent text-[#4E6158] hover:text-[#0F1B16]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center gap-2 shrink-0">
            {user ? (
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline text-xs font-medium text-[#4E6158] truncate max-w-[140px]">
                  {user.name}{user.role === 'admin' ? ' · Admin' : ''}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg border border-[#D4DDD8] bg-white text-xs font-medium text-[#0F1B16] hover:bg-[#F6F8F7] whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg bg-[#0B6B46] text-xs font-semibold text-white hover:bg-[#09593a] transition-colors whitespace-nowrap shrink-0"
              >
                <User className="w-3.5 h-3.5" aria-hidden="true" />
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-5 pb-24 lg:pb-12 space-y-6">
        <div className="flex items-center justify-between gap-4 empty:hidden">
          <p className="text-xs text-[#4E6158] hidden sm:block">
            {currentOverTapeText ? `Current over: ${currentOverTapeText}` : 'Live match feed ready'}
          </p>
          <PWAInstallButton />
        </div>

        <ScoreboardHero
          scoreboard={scoreboard}
          wsStatus={wsStatus}
          loading={initialLoading}
          isAdmin={user?.role === 'admin'}
          simulatorRunning={simulatorRunning}
          onSimulateAction={(action) => void handleSimulateAction(action)}
          onReconnect={connectWebSocket}
          simBusy={simBusy}
        />

        {/* Responsive 12-column desktop layout / single-column tabbed mobile layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Primary Column */}
          <div className="lg:col-span-8 space-y-6">
            <div className={activeTab === 'live' ? 'block' : 'hidden'}>
              <CommentaryAndSummary
                balls={balls}
                summary={summary}
                summaryLoading={summaryLoading}
                summaryError={summaryError}
                onRefreshSummary={() => void refreshSummary()}
              />
            </div>

            <div className={activeTab === 'scorecard' ? 'block' : 'hidden'}>
              <ScorecardView
                scorecard={scorecard}
                loading={scorecardLoading}
                isOfflineSnapshot={isOfflineSnapshot}
                onRefresh={() => void fetchScorecard()}
              />
            </div>

            <div className={activeTab === 'predict' ? 'block' : 'hidden'}>
              <PredictPanel
                scoreboard={scoreboard}
                user={user}
                token={token}
                matchId={MATCH_ID}
                myPredictions={myPredictions}
                leaderboard={leaderboard}
                onRequireAuth={() => setAuthModalOpen(true)}
                onPredictionPlaced={(pred, nextBoard) => {
                  setMyPredictions((prev) => [pred, ...prev]);
                  setLeaderboard(nextBoard);
                }}
              />
            </div>

            {/* Mobile-only dedicated tabs for Chat & Ask */}
            <div className={activeTab === 'chat' ? 'block lg:hidden' : 'hidden'}>
              <ChatPanel
                matchId={MATCH_ID}
                messages={chatMessages}
                user={user}
                token={token}
                onRequireAuth={() => setAuthModalOpen(true)}
                onMessageSent={(msg) =>
                  setChatMessages((prev) =>
                    prev.some((m) => m.id === msg.id) ? prev : [...prev, msg].slice(-100),
                  )
                }
              />
            </div>

            <div className={activeTab === 'ask' ? 'block lg:hidden' : 'hidden'}>
              <AskMatchPanel matchId={MATCH_ID} />
            </div>

            {/* When desktop user clicks Chat nav link, show live feed context below */}
            <div className={activeTab === 'chat' ? 'hidden lg:block' : 'hidden'}>
              <CommentaryAndSummary
                balls={balls}
                summary={summary}
                summaryLoading={summaryLoading}
                summaryError={summaryError}
                onRefreshSummary={() => void refreshSummary()}
              />
            </div>
          </div>

          {/* Right Rail on Desktop: Always-accessible Chat + Ask the Match */}
          <aside className="hidden lg:block lg:col-span-4 space-y-6">
            <ChatPanel
              matchId={MATCH_ID}
              messages={chatMessages}
              user={user}
              token={token}
              onRequireAuth={() => setAuthModalOpen(true)}
              onMessageSent={(msg) =>
                setChatMessages((prev) =>
                  prev.some((m) => m.id === msg.id) ? prev : [...prev, msg].slice(-100),
                )
              }
            />
            <AskMatchPanel matchId={MATCH_ID} />
          </aside>
        </div>
      </main>

      <footer className="hidden lg:block border-t border-[#E2E8E4] bg-white">
        <div className="max-w-7xl mx-auto px-6 py-5 flex items-center justify-between text-xs text-[#4E6158]">
          <span>Krikbuzz Live · Real-time cricket match centre</span>
          <span>Offline scorecard saved automatically on this device</span>
        </div>
      </footer>

      {/* Mobile Bottom Thumb Tab Bar (56px height + 56px top bar = 112px <= 15% of mobile viewport) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E2E8E4] pb-safe"
      >
        <div className="grid grid-cols-5 h-14 items-center">
          {mobileTabItems.map(({ key, label, icon: Icon }) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                aria-current={active ? 'page' : undefined}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-[#0B6B46]' : 'text-[#5C7067]'
                }`}
              >
                <Icon className="w-5 h-5" aria-hidden="true" strokeWidth={active ? 2.25 : 1.75} />
                <span className="text-[11px] font-medium leading-none">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        canClaimAdmin={canClaimAdmin}
        onAuthenticated={(newToken, newUser) => {
          setToken(newToken);
          setUser(newUser);
          if (newUser.role === 'admin') {
            setCanClaimAdmin(false);
          }
        }}
      />

      <OfflineIndicator />
    </div>
  );
}
