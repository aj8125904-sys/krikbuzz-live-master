import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  Flag,
  Loader2,
  Mic,
  MicOff,
  Send,
  Share2,
  Trophy,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useMatchSocket } from '../hooks/useMatchSocket';
import { api } from '../lib/api';
import { getShortBallLabel } from '../lib/cricketEngine';
import type {
  BallRecord,
  ChatMessageRecord,
  LeaderboardEntry,
  MatchSnapshotState,
  PredictionBucket,
  PredictionRecord,
  UserProfile,
} from '../shared/types';
import { MatchGraphs } from './MatchGraphs';

interface LiveMatchCentreProps {
  matchId: string;
  user: UserProfile | null;
  onRequestSignIn: () => void;
  onOpenShare: (snapshot: MatchSnapshotState) => void;
  onSnapshotChange: (snapshot: MatchSnapshotState) => void;
}

type MatchTab = 'commentary' | 'scorecard' | 'graphs' | 'predictions' | 'chat';

export function LiveMatchCentre({
  matchId,
  user,
  onRequestSignIn,
  onOpenShare,
  onSnapshotChange,
}: LiveMatchCentreProps) {
  const [snapshot, setSnapshot] = useState<MatchSnapshotState | null>(null);
  const [balls, setBalls] = useState<BallRecord[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [chat, setChat] = useState<ChatMessageRecord[]>([]);
  const [myPredictions, setMyPredictions] = useState<PredictionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [offlineFallback, setOfflineFallback] = useState(false);

  const [activeTab, setActiveTab] = useState<MatchTab>('commentary');
  const [scorecardInnings, setScorecardInnings] = useState<1 | 2>(1);
  const [scorePulseKey, setScorePulseKey] = useState(0);
  const [eventBanner, setEventBanner] = useState<{
    kind: 'four' | 'six' | 'wicket' | 'milestone';
    title: string;
    detail: string;
    id: number;
  } | null>(null);

  // Notifications (works for guests & signed-in users, with in-app fallback inside iframes/blocked browsers)
  const [wicketAlerts, setWicketAlerts] = useState<boolean>(() => {
    try {
      return localStorage.getItem('krikbuzz-wicket-alerts') === '1';
    } catch {
      return false;
    }
  });
  const [alertNotice, setAlertNotice] = useState<string | null>(null);

  // Predictions state
  const [predBucket, setPredBucket] = useState<PredictionBucket>('6-10');
  const [predBusy, setPredBusy] = useState(false);
  const [predStatus, setPredStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Chat state
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState('');
  const [reportedIds, setReportedIds] = useState<number[]>([]);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Ask the Match state
  const [askInput, setAskInput] = useState('');
  const [askBusy, setAskBusy] = useState(false);
  const [askHistory, setAskHistory] = useState<
    Array<{ question: string; answer: string; grounded: boolean; source: string }>
  >([]);
  const [askError, setAskError] = useState('');
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const pushEventBanner = useCallback(
    (ball: BallRecord) => {
      if (ball.isWicket) {
        setEventBanner({
          kind: 'wicket',
          title: 'WICKET',
          detail: `${ball.dismissedBatter ?? ball.batter} out (${ball.wicketType?.replace('_', ' ') ?? 'out'})`,
          id: Date.now(),
        });
        if (wicketAlerts) {
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            try {
              new Notification('Krikbuzz Live · WICKET!', {
                body: `${ball.dismissedBatter ?? ball.batter} dismissed. ${ball.teamRunsAfter}/${ball.teamWicketsAfter} (${ball.overLabel})`,
              });
            } catch {
              // ignore notification errors; in-app burst banner already shown
            }
          }
          setAlertNotice(`Wicket alert: ${ball.dismissedBatter ?? ball.batter} out (${ball.teamRunsAfter}/${ball.teamWicketsAfter})`);
        }
      } else if (ball.milestone) {
        setEventBanner({
          kind: 'milestone',
          title: 'MILESTONE',
          detail: ball.milestone,
          id: Date.now(),
        });
      } else if (ball.runsOffBat === 6 && ball.extraType === 'none') {
        setEventBanner({
          kind: 'six',
          title: 'MAXIMUM · 6',
          detail: `${ball.batter} clears the rope off ${ball.bowler}`,
          id: Date.now(),
        });
      } else if (ball.runsOffBat === 4 && ball.extraType === 'none') {
        setEventBanner({
          kind: 'four',
          title: 'BOUNDARY · 4',
          detail: `${ball.batter} finds the fence off ${ball.bowler}`,
          id: Date.now(),
        });
      }
    },
    [wicketAlerts],
  );

  // Initial HTTP hydration with offline cache fallback
  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    setOfflineFallback(false);

    void api
      .getMatchDetail(matchId)
      .then((detail) => {
        if (!active) return;
        const snap = detail.match.snapshot;
        setSnapshot(snap);
        setBalls(detail.balls);
        setLeaderboard(detail.leaderboard);
        setChat(detail.chat);
        if (snap) {
          setScorecardInnings(snap.currentInnings);
          onSnapshotChange(snap);
          try {
            localStorage.setItem(
              `krikbuzz-offline-${matchId}`,
              JSON.stringify({ snapshot: snap, balls: detail.balls.slice(-40) }),
            );
          } catch {
            // ignore storage limits
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        try {
          const cached = localStorage.getItem(`krikbuzz-offline-${matchId}`);
          if (cached) {
            const parsed = JSON.parse(cached) as {
              snapshot: MatchSnapshotState;
              balls: BallRecord[];
            };
            setSnapshot(parsed.snapshot);
            setBalls(parsed.balls ?? []);
            setOfflineFallback(true);
            return;
          }
        } catch {
          // ignore
        }
        setLoadError(err instanceof Error ? err.message : 'Unable to load match data.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [matchId, onSnapshotChange]);

  // Load user's predictions when signed in
  const loadMyPredictions = useCallback(async () => {
    if (!user) {
      setMyPredictions([]);
      return;
    }
    try {
      const res = await api.myPredictions(matchId);
      setMyPredictions(res.predictions);
    } catch {
      // ignore
    }
  }, [matchId, user]);

  useEffect(() => {
    void loadMyPredictions();
  }, [loadMyPredictions]);

  // Auto-hide event banner after animation
  useEffect(() => {
    if (!eventBanner) return;
    const t = setTimeout(() => setEventBanner(null), 3000);
    return () => clearTimeout(t);
  }, [eventBanner]);

  // Live WebSocket subscription with replay-before-live catchup
  const lastSeq = snapshot?.lastSeq ?? (balls.length > 0 ? balls[balls.length - 1].seq : 0);
  const { status: wsStatus, activeClients } = useMatchSocket(
    matchId,
    lastSeq,
    !loading && Boolean(snapshot),
    {
      onSnapshot: (nextSnap) => {
        let shouldRefetchBalls = false;
        setSnapshot((prev) => {
          if (prev && nextSnap.lastSeq < prev.lastSeq) {
            shouldRefetchBalls = true;
          }
          return nextSnap;
        });
        setScorecardInnings(nextSnap.currentInnings);
        onSnapshotChange(nextSnap);
        setOfflineFallback(false);
        if (shouldRefetchBalls) {
          void api
            .getMatchDetail(matchId)
            .then((detail) => {
              setBalls(detail.balls);
              if (detail.match.snapshot) setSnapshot(detail.match.snapshot);
            })
            .catch(() => undefined);
        }
      },
      onBall: (ball, nextSnap, replayed) => {
        let updatedBalls: BallRecord[] = [];
        setBalls((prev) => {
          if (prev.some((b) => b.seq === ball.seq)) {
            updatedBalls = prev;
            return prev;
          }
          updatedBalls = [...prev, ball].sort((a, b) => a.seq - b.seq);
          return updatedBalls;
        });
        if (nextSnap) {
          setSnapshot((prev) => {
            if (prev && prev.currentInnings !== nextSnap.currentInnings) {
              setScorecardInnings(nextSnap.currentInnings);
            }
            if (prev && nextSnap.lastSeq < prev.lastSeq) return prev;
            return nextSnap;
          });
          onSnapshotChange(nextSnap);
          try {
            localStorage.setItem(
              `krikbuzz-offline-${matchId}`,
              JSON.stringify({ snapshot: nextSnap, balls: updatedBalls.slice(-40) }),
            );
          } catch {
            // ignore
          }
        }
        if (!replayed) {
          setScorePulseKey((k) => k + 1);
          pushEventBanner(ball);
        }
      },
      onCommentaryUpdate: (seq, commentary, source) => {
        setBalls((prev) =>
          prev.map((b) => (b.seq === seq ? { ...b, commentary, commentarySource: source } : b)),
        );
      },
      onChat: (msg) => {
        setChat((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
        setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      },
      onChatModerated: (messageId, status) => {
        if (status === 'hidden') {
          setChat((prev) => prev.filter((m) => m.id !== messageId));
        }
      },
      onLeaderboard: (nextBoard) => {
        setLeaderboard(nextBoard);
        void loadMyPredictions();
      },
      onInningsSummary: (inningsNumber, summary) => {
        setSnapshot((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            innings: prev.innings.map((inn) =>
              inn.inningsNumber === inningsNumber ? { ...inn, aiSummary: summary } : inn,
            ),
          };
        });
      },
      onReset: (freshSnap) => {
        setSnapshot(freshSnap);
        setBalls([]);
        setScorecardInnings(1);
        onSnapshotChange(freshSnap);
      },
    },
  );

  const toggleWicketAlerts = async () => {
    if (wicketAlerts) {
      setWicketAlerts(false);
      try {
        localStorage.removeItem('krikbuzz-wicket-alerts');
      } catch {
        // ignore
      }
      setAlertNotice('Wicket alerts turned off.');
      window.setTimeout(() => setAlertNotice(null), 2600);
      return;
    }

    let browserGranted = false;
    let denied = false;
    if (typeof Notification !== 'undefined') {
      if (Notification.permission === 'granted') {
        browserGranted = true;
      } else if (Notification.permission === 'denied') {
        denied = true;
      } else {
        try {
          const perm = await Notification.requestPermission();
          browserGranted = perm === 'granted';
          denied = perm === 'denied';
        } catch {
          // Embedded iframe may disallow browser notification prompt; use in-app alerts
        }
      }
    }

    setWicketAlerts(true);
    try {
      localStorage.setItem('krikbuzz-wicket-alerts', '1');
    } catch {
      // ignore
    }
    setAlertNotice(
      browserGranted
        ? 'Wicket alerts enabled (browser + in-app).'
        : denied
          ? 'In-app wicket alerts enabled (browser notifications blocked in settings).'
          : 'In-app wicket alerts enabled for this match.',
    );
    window.setTimeout(() => setAlertNotice(null), 3500);
  };

  const activeInn = snapshot?.innings[snapshot.currentInnings - 1] ?? null;
  const viewInn = snapshot?.innings[scorecardInnings - 1] ?? activeInn;
  const recentDisplayBalls = useMemo(() => [...balls].slice(-12).reverse(), [balls]);
  const currentOverIdx = activeInn ? Math.floor(activeInn.legalBalls / 6) : 0;
  const nextPredictOver = currentOverIdx + 1;
  const alreadyPredictedNext = Boolean(
    activeInn &&
      myPredictions.some(
        (p) => p.inningsNumber === activeInn.inningsNumber && p.overNumber === nextPredictOver,
      ),
  );

  const handleSubmitPrediction = async () => {
    if (!user) {
      onRequestSignIn();
      return;
    }
    if (!snapshot || !activeInn) return;
    setPredBusy(true);
    setPredStatus(null);
    try {
      const res = await api.submitPrediction(matchId, {
        innings: activeInn.inningsNumber,
        over: nextPredictOver,
        bucket: predBucket,
      });
      setMyPredictions((prev) => [res.prediction, ...prev]);
      setPredStatus({
        type: 'ok',
        text: `Prediction locked for Over ${nextPredictOver + 1}: ${predBucket} runs.`,
      });
    } catch (err) {
      setPredStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Prediction could not be saved.',
      });
    } finally {
      setPredBusy(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequestSignIn();
      return;
    }
    const text = chatInput.trim();
    if (!text) return;
    setChatBusy(true);
    setChatError('');
    try {
      const res = await api.sendChat(matchId, text);
      setChat((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
      setChatInput('');
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Could not send message.');
    } finally {
      setChatBusy(false);
    }
  };

  const handleReportChat = async (msgId: number) => {
    if (!user) {
      onRequestSignIn();
      return;
    }
    try {
      await api.reportChat(matchId, msgId);
      setReportedIds((prev) => [...prev, msgId]);
    } catch {
      // ignore
    }
  };

  const handleAsk = async (presetQuestion?: string) => {
    const q = (presetQuestion ?? askInput).trim();
    if (q.length < 2) return;
    setAskBusy(true);
    setAskError('');
    try {
      const res = await api.askMatch(matchId, q);
      setAskHistory((prev) => [
        { question: q, answer: res.answer, grounded: res.grounded, source: res.source },
        ...prev.slice(0, 5),
      ]);
      if (!presetQuestion) setAskInput('');
    } catch (err) {
      setAskError(err instanceof Error ? err.message : 'Unable to answer right now.');
    } finally {
      setAskBusy(false);
    }
  };

  const handleVoiceInput = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
        stop: () => void;
      };
    };

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setAskError('Voice input is not supported in this browser.');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript ?? '';
      if (transcript) {
        setAskInput(transcript);
        void handleAsk(transcript);
      }
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => {
      setListening(false);
      setAskError('Microphone capture failed or was denied.');
    };
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse py-4">
        <div className="h-44 rounded-2xl bg-slate-200 dark:bg-slate-800/70" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 h-96 rounded-xl bg-slate-200 dark:bg-slate-800/70" />
          <div className="lg:col-span-4 h-96 rounded-xl bg-slate-200 dark:bg-slate-800/70" />
        </div>
      </div>
    );
  }

  if (loadError || !snapshot) {
    return (
      <div className="rounded-xl border border-red-300 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-8 text-center">
        <p className="text-sm font-medium text-red-700 dark:text-red-300">
          {loadError || 'Match data is not available yet.'}
        </p>
      </div>
    );
  }

  const battingCard = viewInn?.battingCard ?? [];
  const bowlingCard = viewInn?.bowlingCard ?? [];
  const fow = viewInn?.fallOfWickets ?? [];

  const renderBallChip = (ball: BallRecord) => {
    const label = getShortBallLabel(ball);
    let tone = 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200';
    if (ball.isWicket) tone = 'bg-[#EF4444] text-white font-bold';
    else if (ball.runsOffBat === 6 && ball.extraType === 'none')
      tone = 'bg-[#F4D35E] text-[#08111F] font-bold';
    else if (ball.runsOffBat === 4 && ball.extraType === 'none')
      tone = 'bg-[#3B82F6] text-white font-bold';
    else if (ball.extraType !== 'none')
      tone = 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200';

    return (
      <span
        key={ball.seq}
        className={`inline-flex items-center justify-center min-w-[30px] h-[30px] px-1.5 rounded-full text-xs font-mono tabular-nums shrink-0 ${tone}`}
      >
        {label}
      </span>
    );
  };

  return (
    <div className="space-y-6 pb-20 md:pb-12 animate-fade-slide">
      {/* Automated Cricbuzz × Mood Indigo Burst Popup (4 / 6 / Wicket / Milestone) */}
      {eventBanner && (
        <div
          key={eventBanner.id}
          role="status"
          aria-live="polite"
          className="fixed top-28 left-1/2 -translate-x-1/2 z-40 pointer-events-none w-[min(92vw,520px)]"
        >
          <div
            className={`animate-burst-popup rounded-3xl px-6 py-4 border-4 shadow-[0_24px_60px_-10px_rgba(22,18,66,0.8)] flex flex-col items-center text-center gap-1 ${
              eventBanner.kind === 'wicket'
                ? 'bg-gradient-to-br from-[#BE123C] to-[#E11D48] text-[#FFFDF5] border-[#F5D565]'
                : eventBanner.kind === 'six' || eventBanner.kind === 'milestone'
                  ? 'bg-gradient-to-br from-[#F5D565] via-[#FFE27A] to-[#F59E0B] text-[#161242] border-[#161242]'
                  : 'bg-gradient-to-br from-[#231C5E] to-[#3B82F6] text-[#FFFDF5] border-[#F5D565]'
            }`}
          >
            <span className="font-poster text-3xl sm:text-4xl tracking-wider leading-none">
              {eventBanner.title}
            </span>
            <span className="text-xs sm:text-sm font-bold opacity-95 mt-0.5">
              {eventBanner.detail}
            </span>
          </div>
        </div>
      )}

      {offlineFallback && (
        <div className="rounded-lg border border-amber-300 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200">
          Showing cached offline scorecard. Live updates will resume when connection returns.
        </div>
      )}

      {alertNotice && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-[#3B82F6]/30 dark:border-[#F5D565]/35 bg-[#3B82F6]/10 dark:bg-[#F5D565]/10 px-4 py-2 text-xs font-medium text-[#19144A] dark:text-[#F5D565]"
        >
          {alertNotice}
        </div>
      )}

      {/* Primary Scoreboard Banner */}
      <section className="rounded-3xl border-2 border-[#19144A]/15 dark:border-[#F5D565]/30 bg-white dark:bg-[#231C5E] overflow-hidden shadow-[0_18px_45px_-20px_rgba(22,18,66,0.5)]">
        <div className="px-5 sm:px-7 py-3 border-b border-[#19144A]/10 dark:border-[#F5D565]/20 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-[#DDD6FE]/85">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
            <span className="font-semibold text-[#B45309] dark:text-[#F4D35E] whitespace-nowrap">
              {snapshot.isDemo ? 'DEMO · SIMULATED' : 'LIVE'}
            </span>
            <span aria-hidden="true" className="hidden sm:inline">·</span>
            <span className="truncate max-w-full">{snapshot.series}</span>
            <span aria-hidden="true" className="hidden sm:inline">·</span>
            <span className="hidden sm:inline truncate">{snapshot.venue}</span>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <span className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums whitespace-nowrap">
              {wsStatus === 'connected' ? (
                <Wifi className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              )}
              {wsStatus === 'connected' ? (
                <>
                  <span>Live sync</span>
                  <span aria-hidden="true" className="hidden sm:inline">·</span>
                  <span className="hidden sm:inline">{activeClients} watching</span>
                  <span aria-hidden="true">·</span>
                  <span className="whitespace-nowrap">seq #{snapshot.lastSeq}</span>
                </>
              ) : wsStatus === 'reconnecting' ? (
                'Reconnecting...'
              ) : (
                'Connecting...'
              )}
            </span>

            <button
              type="button"
              onClick={toggleWicketAlerts}
              aria-label={wicketAlerts ? 'Disable wicket alerts' : 'Enable wicket alerts'}
              className="min-h-[34px] px-2.5 rounded-md border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {wicketAlerts ? <Bell className="w-3.5 h-3.5 text-[#3B82F6]" /> : <BellOff className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">Alerts</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenShare(snapshot)}
              aria-label="Share live score"
              className="min-h-[34px] px-2.5 rounded-md border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Share</span>
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-7 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-7 space-y-2">
            <div className="flex items-baseline gap-4 flex-wrap">
              <span className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                {activeInn?.battingTeamShort ?? snapshot.teamAShort}
              </span>
              <span
                key={scorePulseKey}
                className="font-display text-5xl sm:text-6xl font-extrabold tracking-tight text-[#3B82F6] dark:text-[#F4D35E] tabular-nums animate-score-tick"
              >
                {activeInn ? `${activeInn.runs}/${activeInn.wickets}` : '0/0'}
              </span>
              <span className="font-mono text-lg sm:text-xl text-slate-500 dark:text-slate-400 tabular-nums">
                ({activeInn?.overs ?? '0.0'} / {snapshot.maxOvers})
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-mono tabular-nums">
              <span>CRR {activeInn ? activeInn.runRate.toFixed(2) : '0.00'}</span>
              {snapshot.target !== null && (
                <>
                  <span>Target {snapshot.target}</span>
                  {snapshot.status !== 'completed' &&
                    snapshot.runsNeeded !== null &&
                    snapshot.runsNeeded > 0 &&
                    snapshot.ballsRemaining !== null &&
                    snapshot.ballsRemaining > 0 && (
                      <>
                        <span>
                          Need {snapshot.runsNeeded} run{snapshot.runsNeeded === 1 ? '' : 's'} off{' '}
                          {snapshot.ballsRemaining}b
                        </span>
                        <span>RRR {snapshot.requiredRunRate?.toFixed(2) ?? '0.00'}</span>
                      </>
                    )}
                </>
              )}
              {snapshot.resultSummary && (
                <span className="font-sans font-semibold text-emerald-600 dark:text-emerald-400">
                  {snapshot.resultSummary}
                </span>
              )}
            </div>

            {activeInn && (
              <div className="pt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                {(() => {
                  const s = activeInn.battingCard.find((b) => b.name === activeInn.striker);
                  const ns = activeInn.battingCard.find((b) => b.name === activeInn.nonStriker);
                  const bw = activeInn.bowlingCard.find((b) => b.name === activeInn.currentBowler);
                  return (
                    <>
                      <span>
                        <strong className="font-semibold">{activeInn.striker}*</strong>{' '}
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {s?.runs ?? 0}({s?.balls ?? 0})
                        </span>
                      </span>
                      <span>
                        {activeInn.nonStriker}{' '}
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {ns?.runs ?? 0}({ns?.balls ?? 0})
                        </span>
                      </span>
                      <span>
                        Bowling: <strong className="font-semibold">{activeInn.currentBowler}</strong>{' '}
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {bw?.wickets ?? 0}/{bw?.runsConceded ?? 0} ({bw?.overs ?? '0.0'})
                        </span>
                      </span>
                    </>
                  );
                })()}
              </div>
            )}
          </div>

          <div className="md:col-span-5 flex flex-col md:items-end gap-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">Recent deliveries</span>
            <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-1">
              {recentDisplayBalls.length === 0 ? (
                <span className="text-xs text-slate-400">Waiting for first ball...</span>
              ) : (
                recentDisplayBalls.map(renderBallChip)
              )}
            </div>
            {snapshot.innings[0]?.runs > 0 && snapshot.currentInnings === 2 && (
              <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                1st Inn: {snapshot.innings[0].battingTeamShort} {snapshot.innings[0].runs}/
                {snapshot.innings[0].wickets} ({snapshot.innings[0].overs})
              </p>
            )}
          </div>
        </div>
      </section>

      {/* AI Innings Highlights when an innings ends */}
      {snapshot.innings.some((i) => i.aiSummary && i.aiSummary.length > 0) && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-3">
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            AI Innings Highlights
          </h2>
          {snapshot.innings
            .filter((i) => i.aiSummary && i.aiSummary.length > 0)
            .map((inn) => (
              <div key={inn.inningsNumber} className="space-y-1.5">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Innings {inn.inningsNumber} · {inn.battingTeamShort} ({inn.runs}/{inn.wickets}) · AI-generated summary
                </p>
                <ul className="space-y-1 text-sm text-slate-700 dark:text-slate-200 list-disc pl-5">
                  {inn.aiSummary!.map((line, idx) => (
                    <li key={idx}>{line}</li>
                  ))}
                </ul>
              </div>
            ))}
        </section>
      )}

      {/* Main Split Stage + Interactive Right Rail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-5 min-w-0">
          {/* Interactive Tabs */}
          <div
            role="tablist"
            aria-label="Match centre sections"
            className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900"
          >
            {(
              [
                { id: 'commentary', label: 'Commentary', shortLabel: 'Comm' },
                { id: 'scorecard', label: 'Scorecard', shortLabel: 'Score' },
                { id: 'graphs', label: 'Graphs', shortLabel: 'Graphs' },
                { id: 'predictions', label: 'Predictions', shortLabel: 'Predict' },
                { id: 'chat', label: 'Fan Chat', shortLabel: 'Chat' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                role="tab"
                type="button"
                aria-selected={activeTab === t.id}
                onClick={() => setActiveTab(t.id)}
                className={`px-1 sm:px-3 py-2 text-[11px] sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap text-center cursor-pointer ${
                  activeTab === t.id
                    ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span className="sm:hidden">{t.shortLabel}</span>
                <span className="hidden sm:inline">{t.label}</span>
              </button>
            ))}
          </div>

          {/* Commentary Tab */}
          {activeTab === 'commentary' && (
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] divide-y divide-slate-200/70 dark:divide-slate-800/70">
              {balls.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Ball-by-ball commentary will stream in here as deliveries are bowled.
                </div>
              ) : (
                [...balls].reverse().map((b) => (
                  <div
                    key={b.seq}
                    className="p-4 flex items-start gap-3.5 hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors"
                  >
                    <div className="flex flex-col items-center gap-1.5 shrink-0 w-12">
                      <span className="font-mono text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                        {b.overLabel}
                      </span>
                      {renderBallChip(b)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400 mb-0.5">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          {b.bowler} to {b.batter}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {b.teamRunsAfter}/{b.teamWicketsAfter}
                        </span>
                        {b.commentarySource === 'ai' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#3B82F6]">AI commentary</span>
                          </>
                        )}
                      </div>
                      <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                        {b.commentary}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </section>
          )}

          {/* Scorecard Tab */}
          {activeTab === 'scorecard' && viewInn && (
            <div className="space-y-5 animate-fade-slide">
              <div className="flex items-center gap-2">
                {snapshot.innings.map((inn) => (
                  <button
                    key={inn.inningsNumber}
                    type="button"
                    onClick={() => setScorecardInnings(inn.inningsNumber)}
                    className={`px-4 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      scorecardInnings === inn.inningsNumber
                        ? 'border-[#3B82F6] bg-[#3B82F6]/10 text-[#3B82F6]'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {inn.battingTeamShort} · {inn.runs}/{inn.wickets} ({inn.overs})
                  </button>
                ))}
              </div>

              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800">
                  <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                    Batting · {viewInn.battingTeam}
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <th className="px-4 py-2.5 text-left font-medium">Batter</th>
                        <th className="px-4 py-2.5 text-right font-medium">R</th>
                        <th className="px-4 py-2.5 text-right font-medium">B</th>
                        <th className="px-4 py-2.5 text-right font-medium">4s</th>
                        <th className="px-4 py-2.5 text-right font-medium">6s</th>
                        <th className="px-4 py-2.5 text-right font-medium">SR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                      {battingCard.map((b) => (
                        <tr key={b.name}>
                          <td className="px-4 py-2.5">
                            <p className="font-medium text-slate-900 dark:text-white">
                              {b.name}
                              {!b.isOut && b.name === viewInn.striker ? '*' : ''}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">{b.dismissalText}</p>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                            {b.runs}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {b.balls}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {b.fours}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {b.sixes}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {b.strikeRate.toFixed(1)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                  <span>
                    Extras: {viewInn.extras.total} (wd {viewInn.extras.wides}, nb {viewInn.extras.noBalls}, b {viewInn.extras.byes}, lb {viewInn.extras.legByes})
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    Total: {viewInn.runs}/{viewInn.wickets} ({viewInn.overs} ov)
                  </span>
                </div>
              </section>

              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800">
                  <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                    Bowling · {viewInn.bowlingTeam}
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <th className="px-4 py-2.5 text-left font-medium">Bowler</th>
                        <th className="px-4 py-2.5 text-right font-medium">O</th>
                        <th className="px-4 py-2.5 text-right font-medium">M</th>
                        <th className="px-4 py-2.5 text-right font-medium">R</th>
                        <th className="px-4 py-2.5 text-right font-medium">W</th>
                        <th className="px-4 py-2.5 text-right font-medium">ECON</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                      {bowlingCard.map((bw) => (
                        <tr key={bw.name}>
                          <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">
                            {bw.name}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {bw.overs}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {bw.maidens}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {bw.runsConceded}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums text-[#3B82F6]">
                            {bw.wickets}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {bw.economy.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {fow.length > 0 && (
                <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5">
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white mb-2">
                    Fall of Wickets
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed font-mono tabular-nums">
                    {fow
                      .map((f) => `${f.score}-${f.wicketNumber} (${f.batter}, ${f.overs})`)
                      .join(' · ')}
                  </p>
                </section>
              )}
            </div>
          )}

          {/* Graphs Tab */}
          {activeTab === 'graphs' && <MatchGraphs balls={balls} snapshot={snapshot} />}

          {/* Predictions & Leaderboard Tab */}
          {activeTab === 'predictions' && (
            <div className="space-y-6 animate-fade-slide">
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
                <div>
                  <h3 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                    Predict Over {nextPredictOver + 1} Runs (Free Points)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    10 pts exact bucket · 3 pts adjacent bucket · Locks the moment Over {nextPredictOver + 1} begins · No money or stakes.
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  {(['0-5', '6-10', '11+'] as const).map((bucket) => (
                    <button
                      key={bucket}
                      type="button"
                      onClick={() => setPredBucket(bucket)}
                      className={`h-14 rounded-xl border text-center transition-colors cursor-pointer ${
                        predBucket === bucket
                          ? 'border-[#3B82F6] bg-[#3B82F6]/15 text-[#3B82F6] font-bold'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <span className="font-mono text-base tabular-nums">{bucket}</span>
                      <span className="block text-[11px] opacity-75">runs</span>
                    </button>
                  ))}
                </div>

                {predStatus && (
                  <p
                    className={`text-xs ${
                      predStatus.type === 'ok'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {predStatus.text}
                  </p>
                )}

                <button
                  type="button"
                  disabled={
                    predBusy ||
                    alreadyPredictedNext ||
                    snapshot.status === 'completed' ||
                    nextPredictOver >= snapshot.maxOvers
                  }
                  onClick={handleSubmitPrediction}
                  className="w-full h-11 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {!user
                    ? 'Sign In to Lock Prediction'
                    : snapshot.status === 'completed'
                      ? 'Match Completed'
                      : nextPredictOver >= snapshot.maxOvers
                        ? 'Final over in progress'
                        : alreadyPredictedNext
                          ? `Prediction Locked for Over ${nextPredictOver + 1}`
                          : predBusy
                            ? 'Saving...'
                            : `Lock Prediction: ${predBucket} Runs`}
                </button>
              </section>

              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-[#F4D35E]" />
                  <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                    Live Points Leaderboard
                  </h3>
                </div>
                {leaderboard.length === 0 ? (
                  <p className="p-6 text-sm text-slate-500 dark:text-slate-400 text-center">
                    No scored predictions yet. Lock a prediction above to appear once the over finishes.
                  </p>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                        <th className="px-5 py-2.5 text-left font-medium w-12">#</th>
                        <th className="px-5 py-2.5 text-left font-medium">Fan</th>
                        <th className="px-5 py-2.5 text-right font-medium">Exact</th>
                        <th className="px-5 py-2.5 text-right font-medium">Points</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                      {leaderboard.map((row) => (
                        <tr key={row.userId}>
                          <td className="px-5 py-2.5 font-mono tabular-nums text-slate-500">
                            {row.rank}
                          </td>
                          <td className="px-5 py-2.5 font-medium text-slate-900 dark:text-white">
                            {row.userName}
                          </td>
                          <td className="px-5 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {row.exactHits}
                          </td>
                          <td className="px-5 py-2.5 text-right font-mono font-bold tabular-nums text-[#3B82F6]">
                            {row.points}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>

              {myPredictions.length > 0 && (
                <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-2">
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    My Prediction History
                  </h3>
                  <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70 text-xs">
                    {myPredictions.map((p) => (
                      <div key={p.id} className="py-2 flex items-center justify-between gap-2 font-mono tabular-nums">
                        <span className="text-slate-700 dark:text-slate-300">
                          Inn {p.inningsNumber} · Ov {p.overNumber + 1} · Pick {p.bucket}
                        </span>
                        <span
                          className={
                            p.pointsAwarded === null
                              ? 'text-slate-400'
                              : p.pointsAwarded >= 10
                                ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                                : p.pointsAwarded > 0
                                  ? 'text-amber-600 dark:text-amber-400 font-bold'
                                  : 'text-slate-500'
                          }
                        >
                          {p.pointsAwarded === null
                            ? 'Pending'
                            : `${p.actualRuns} runs · +${p.pointsAwarded} pts`}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* Fan Chat Tab */}
          {activeTab === 'chat' && (
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col h-[460px] animate-fade-slide">
              <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-900 dark:text-white text-sm">
                  Live Fan Chat
                </span>
                <span>Moderated · Max 5 msgs / 10s</span>
              </div>

              <div className="flex-1 overflow-y-auto broadcast-scroll p-4 space-y-3">
                {chat.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-8">
                    No messages yet. Cheer on the match responsibly!
                  </p>
                ) : (
                  chat.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-lg bg-slate-50 dark:bg-[#08111F] px-3.5 py-2.5 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {m.userName}
                          </span>
                          {m.userRole === 'admin' && (
                            <span className="text-[#3B82F6] font-medium">Admin</span>
                          )}
                          <span className="font-mono text-[11px] tabular-nums">
                            {new Date(m.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <p className="text-sm text-slate-800 dark:text-slate-100 mt-0.5 break-words">
                          {m.text}
                        </p>
                      </div>
                      {user && user.id !== m.userId && (
                        <button
                          type="button"
                          disabled={reportedIds.includes(m.id)}
                          onClick={() => handleReportChat(m.id)}
                          aria-label={`Report message from ${m.userName}`}
                          className="text-slate-400 hover:text-red-500 disabled:opacity-40 p-1 cursor-pointer shrink-0"
                        >
                          <Flag className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))
                )}
                <div ref={chatEndRef} />
              </div>

              {chatError && (
                <p className="px-4 pb-2 text-xs text-red-600 dark:text-red-400">{chatError}</p>
              )}

              <form
                onSubmit={handleSendChat}
                className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
              >
                <input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  maxLength={300}
                  placeholder={user ? 'Write a message...' : 'Sign in to join fan chat'}
                  className="flex-1 h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#08111F] px-3 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#3B82F6]"
                />
                <button
                  type="submit"
                  disabled={chatBusy}
                  aria-label="Send chat message"
                  className="h-10 px-4 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-60 text-white text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </section>
          )}
        </div>

        {/* Persistent Right Rail: Ask the Match AI */}
        <aside className="lg:col-span-4 space-y-5">
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
            <div>
              <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                Ask the Match
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Grounded strictly in stored ball-by-ball facts. Refuses missing data.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {['Who is the top scorer?', 'Best bowler so far?', 'Current run rate?'].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void handleAsk(q)}
                  className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleAsk();
              }}
              className="flex items-center gap-2"
            >
              <input
                value={askInput}
                onChange={(e) => setAskInput(e.target.value)}
                placeholder="Ask about score, batters, bowlers..."
                className="flex-1 h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#08111F] px-3 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#3B82F6]"
              />
              <button
                type="button"
                onClick={handleVoiceInput}
                aria-label={listening ? 'Stop voice input' : 'Ask with voice'}
                className={`h-10 w-10 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                  listening
                    ? 'border-red-500 bg-red-500 text-white'
                    : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <button
                type="submit"
                disabled={askBusy}
                aria-label="Ask the match"
                className="h-10 min-w-[54px] px-3.5 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center cursor-pointer whitespace-nowrap"
              >
                {askBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Ask'}
              </button>
            </form>

            {askError && (
              <p className="text-xs text-red-600 dark:text-red-400">{askError}</p>
            )}

            <div className="space-y-3 max-h-72 overflow-y-auto broadcast-scroll">
              {askHistory.map((item, idx) => (
                <div
                  key={idx}
                  className="rounded-lg bg-slate-50 dark:bg-[#08111F] p-3 space-y-1 text-xs"
                >
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    Q: {item.question}
                  </p>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {item.answer}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {item.source === 'ai' ? 'AI-generated answer' : 'Direct scorecard lookup'} ·{' '}
                    {item.grounded ? 'Grounded in match data' : 'Data unavailable notice'}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Compact Next-Over Quick Pick */}
          {activeTab !== 'predictions' && (
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  Over {nextPredictOver + 1} Pick
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('predictions')}
                  className="text-xs text-[#3B82F6] hover:underline cursor-pointer"
                >
                  Leaderboard →
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(['0-5', '6-10', '11+'] as const).map((bucket) => (
                  <button
                    key={bucket}
                    type="button"
                    onClick={() => setPredBucket(bucket)}
                    className={`py-2 rounded-lg border text-xs font-mono tabular-nums cursor-pointer ${
                      predBucket === bucket
                        ? 'border-[#3B82F6] bg-[#3B82F6]/15 text-[#3B82F6] font-bold'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {bucket}
                  </button>
                ))}
              </div>
              {predStatus && (
                <p
                  className={`text-xs ${
                    predStatus.type === 'ok'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {predStatus.text}
                </p>
              )}
              <button
                type="button"
                disabled={
                  predBusy ||
                  alreadyPredictedNext ||
                  snapshot.status === 'completed' ||
                  nextPredictOver >= snapshot.maxOvers
                }
                onClick={handleSubmitPrediction}
                className="w-full h-9 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
              >
                {!user
                  ? 'Sign In to Predict'
                  : snapshot.status === 'completed'
                    ? 'Match Completed'
                    : nextPredictOver >= snapshot.maxOvers
                      ? 'Final over in progress'
                      : alreadyPredictedNext
                        ? `Locked for Over ${nextPredictOver + 1}`
                        : predBusy
                          ? 'Saving...'
                          : `Predict ${predBucket} Runs`}
              </button>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
