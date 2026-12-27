import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crown,
  Gamepad2,
  Gavel,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SkipForward,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatLakhs, getAuctionIncrement, getQuickBidIncrements } from '../lib/auctionRules';
import type {
  AuctionRoomState,
  AuctionRoomSummary,
  UserProfile,
} from '../shared/types';

export interface AuctionSquadLaunchPayload {
  teamName: string;
  teamShort: string;
  color: string;
  playerNames: string[];
  playerIds: string[];
}

interface AuctionRoomViewProps {
  user: UserProfile | null;
  onRequestSignIn: () => void;
  onLaunchAuctionSquad?: (payload: AuctionSquadLaunchPayload) => void;
}

const DEFAULT_ROOM_ID = 'premier-2026';
const SET_FILTERS = ['All', 'Marquee', 'Batters', 'All-Rounders', 'Fast Bowlers', 'Spinners', 'Wicketkeepers'] as const;

export function AuctionRoomView({ user, onRequestSignIn, onLaunchAuctionSquad }: AuctionRoomViewProps) {
  const [rooms, setRooms] = useState<AuctionRoomSummary[]>([]);
  const [roomId, setRoomId] = useState(DEFAULT_ROOM_ID);
  const [auction, setAuction] = useState<AuctionRoomState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [poolTab, setPoolTab] = useState<'upcoming' | 'sold' | 'unsold'>('upcoming');
  const [setFilter, setSetFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [inspectTeamId, setInspectTeamId] = useState<number | null>(null);
  const [hammerPopup, setHammerPopup] = useState<{
    outcome: 'sold' | 'unsold';
    playerName: string;
    teamShort?: string;
    priceLakhs?: number;
  } | null>(null);

  // Admin custom player form
  const [newName, setNewName] = useState('');
  const [newCountry, setNewCountry] = useState('India');
  const [newRole, setNewRole] = useState<'Batter' | 'Bowler' | 'All-Rounder' | 'Wicketkeeper'>('Batter');
  const [newBowlingStyle, setNewBowlingStyle] = useState('Right-arm medium');
  const [newBaseLakhs, setNewBaseLakhs] = useState(100);
  const [newRating, setNewRating] = useState(820);

  const popupTimerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const lastBidIdRef = useRef<number>(0);
  const lastSecRef = useRef<number>(0);
  const soundEnabledRef = useRef(true);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  const playSfx = useCallback((kind: 'paddle' | 'gavel' | 'tick' | 'cheer') => {
    if (!soundEnabledRef.current) return;
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const ctx = audioCtxRef.current ?? new Ctx();
      audioCtxRef.current = ctx;
      const now = ctx.currentTime;

      if (kind === 'paddle') {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(640, now);
        osc.frequency.exponentialRampToValueAtTime(920, now + 0.06);
        g.gain.setValueAtTime(0.18, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.connect(g).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.1);
      } else if (kind === 'gavel') {
        [0, 0.14].forEach((offset) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(190, now + offset);
          osc.frequency.exponentialRampToValueAtTime(65, now + offset + 0.11);
          g.gain.setValueAtTime(0.24, now + offset);
          g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.12);
          osc.connect(g).connect(ctx.destination);
          osc.start(now + offset);
          osc.stop(now + offset + 0.13);
        });
      } else if (kind === 'tick') {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, now);
        g.gain.setValueAtTime(0.07, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
        osc.connect(g).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.06);
      } else if (kind === 'cheer') {
        const len = Math.floor(ctx.sampleRate * 0.55);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * 0.15;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const flt = ctx.createBiquadFilter();
        flt.type = 'bandpass';
        flt.frequency.setValueAtTime(1000, now);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.2, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
        src.connect(flt).connect(g).connect(ctx.destination);
        src.start(now);
      }
    } catch {
      // audio blocked before user gesture
    }
  }, []);

  const loadRooms = useCallback(async () => {
    try {
      const res = await api.listAuctionRooms();
      setRooms(res.rooms);
    } catch {
      // ignore room list errors
    }
  }, []);

  const loadAuction = useCallback(async (targetRoom: string) => {
    setLoading(true);
    try {
      const res = await api.getAuction(targetRoom);
      setAuction(res.auction);
      lastBidIdRef.current = res.auction.recentBids[0]?.id ?? 0;
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load auction room.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  useEffect(() => {
    void loadAuction(roomId);
  }, [roomId, loadAuction]);

  // Real-time WebSocket subscription for live multi-member bidding
  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws?matchId=auction:${encodeURIComponent(roomId)}`);

    ws.onopen = () => setWsConnected(true);
    ws.onclose = () => setWsConnected(false);
    ws.onerror = () => setWsConnected(false);
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data) as {
          type?: string;
          auction?: AuctionRoomState;
          hammer?: {
            outcome: 'sold' | 'unsold';
            playerName: string;
            teamShort?: string;
            priceLakhs?: number;
          } | null;
        };
        if ((msg.type === 'auction_update' || msg.type === 'auction_hammer') && msg.auction) {
          const topBidId = msg.auction.recentBids[0]?.id ?? 0;
          if (msg.type === 'auction_update' && topBidId > lastBidIdRef.current) {
            playSfx('paddle');
          }
          lastBidIdRef.current = Math.max(lastBidIdRef.current, topBidId);
          setAuction(msg.auction);
        }
        if (msg.type === 'auction_hammer' && msg.hammer) {
          playSfx('gavel');
          if (msg.hammer.outcome === 'sold' && (msg.hammer.priceLakhs ?? 0) >= 800) {
            setTimeout(() => playSfx('cheer'), 200);
          }
          setHammerPopup(msg.hammer);
          if (popupTimerRef.current) window.clearTimeout(popupTimerRef.current);
          popupTimerRef.current = window.setTimeout(() => setHammerPopup(null), 3200);
          void loadRooms();
        }
      } catch {
        // ignore malformed frame
      }
    };

    return () => {
      if (popupTimerRef.current) window.clearTimeout(popupTimerRef.current);
      ws.close();
    };
  }, [roomId, playSfx, loadRooms]);

  const awaitingFirstBid = Boolean(
    auction && auction.status === 'live' && auction.currentPlayerId && !auction.currentBidderTeamId,
  );

  // Countdown ticker derived from server timerEndsAt
  useEffect(() => {
    const tick = () => {
      if (!auction?.timerEndsAt || auction.status !== 'live' || awaitingFirstBid) {
        setSecondsLeft(0);
        return;
      }
      const diff = Math.max(0, Math.ceil((new Date(auction.timerEndsAt).getTime() - Date.now()) / 1000));
      setSecondsLeft(diff);
      if (diff > 0 && diff <= 5 && diff !== lastSecRef.current) {
        playSfx('tick');
      }
      lastSecRef.current = diff;
    };
    tick();
    const id = window.setInterval(tick, 400);
    return () => window.clearInterval(id);
  }, [auction?.timerEndsAt, auction?.status, awaitingFirstBid, playSfx]);

  const currentLot = useMemo(
    () => auction?.players.find((p) => p.id === auction.currentPlayerId) ?? null,
    [auction],
  );

  const highestTeam = useMemo(
    () => auction?.teams.find((t) => t.id === auction.currentBidderTeamId) ?? null,
    [auction],
  );

  const myTeam = useMemo(
    () => (user ? auction?.teams.find((t) => t.ownerUserId === user.id) ?? null : null),
    [auction, user],
  );

  const inspectedTeam = useMemo(
    () => auction?.teams.find((t) => t.id === inspectTeamId) ?? myTeam ?? auction?.teams[0] ?? null,
    [auction, inspectTeamId, myTeam],
  );

  const currentLotBids = useMemo(
    () => (currentLot && auction ? auction.recentBids.filter((b) => b.playerId === currentLot.id) : []),
    [auction, currentLot],
  );

  const handleClaimTeam = async (teamId: number) => {
    if (!user) {
      onRequestSignIn();
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await api.claimAuctionTeam(roomId, teamId);
      setAuction(res.auction);
      setInspectTeamId(teamId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to claim team.');
    } finally {
      setBusy(false);
    }
  };

  const handleBid = async (teamId: number, incrementLakhs?: number) => {
    if (!user) {
      onRequestSignIn();
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await api.placeAuctionBid(roomId, teamId, incrementLakhs);
      setAuction(res.auction);
      playSfx('paddle');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bid failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleHammer = async (
    action: 'sell' | 'unsold' | 'next' | 'pause' | 'resume' | 'reset' | 'reauction_unsold' | 'rival_bid',
  ) => {
    if (!user || user.role !== 'admin') return;
    setBusy(true);
    setError('');
    try {
      const res = await api.auctionHammer(roomId, action);
      setAuction(res.auction);
      if (action === 'sell' || action === 'unsold') {
        playSfx('gavel');
        void loadRooms();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Auctioneer action failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || user.role !== 'admin' || !newName.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.addAuctionPlayer(roomId, {
        name: newName.trim(),
        country: newCountry.trim() || 'India',
        role: newRole,
        bowlingStyle: newBowlingStyle.trim() || 'Right-arm medium',
        basePriceLakhs: newBaseLakhs,
        rating: newRating,
      });
      setAuction(res.auction);
      setNewName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add player.');
    } finally {
      setBusy(false);
    }
  };

  const getTeamSquad = useCallback(
    (teamId: number) => auction?.players.filter((p) => p.status === 'sold' && p.soldToTeamId === teamId) ?? [],
    [auction],
  );

  const countRoles = (list: AuctionRoomState['players']) => ({
    bat: list.filter((p) => p.role === 'Batter').length,
    wk: list.filter((p) => p.role === 'Wicketkeeper').length,
    ar: list.filter((p) => p.role === 'All-Rounder').length,
    bowl: list.filter((p) => p.role === 'Bowler').length,
    os: list.filter((p) => p.country !== 'India').length,
  });

  if (loading && !auction) {
    return (
      <div className="py-16 text-center text-sm text-[#DDD6FE]/80">
        Setting up the live franchise auction table...
      </div>
    );
  }

  if (!auction) {
    return (
      <div className="py-16 text-center text-sm text-red-400">
        {error || 'Auction room unavailable.'}
      </div>
    );
  }

  const baseIncrement = getAuctionIncrement(auction.currentBidLakhs);
  const quickIncrements = getQuickBidIncrements(auction.currentBidLakhs);
  const nextBidAmount =
    auction.currentBidderTeamId === null
      ? currentLot?.basePriceLakhs ?? auction.currentBidLakhs
      : auction.currentBidLakhs + baseIncrement;

  const isMyTeamLeading = Boolean(myTeam && auction.currentBidderTeamId === myTeam.id);

  const filteredPool = auction.players.filter((p) => {
    if (p.status !== poolTab) return false;
    if (setFilter !== 'All' && p.categorySet !== setFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.country.toLowerCase().includes(q) ||
        p.role.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const soldCount = auction.players.filter((p) => p.status === 'sold').length;
  const unsoldCount = auction.players.filter((p) => p.status === 'unsold').length;
  const totalSpentLakhs = auction.teams.reduce((s, t) => s + (t.purseTotalLakhs - t.purseRemainingLakhs), 0);

  return (
    <div className="space-y-7 pb-24 md:pb-16 animate-fade-slide">
      {/* Hammer Sold / Unsold Celebration Popup */}
      {hammerPopup && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-24 left-1/2 -translate-x-1/2 z-50 pointer-events-none w-[min(92vw,520px)]"
        >
          <div
            className={`animate-burst-popup rounded-3xl px-7 py-5 border-4 text-center shadow-[0_24px_60px_-10px_rgba(22,18,66,0.9)] ${
              hammerPopup.outcome === 'sold'
                ? 'bg-gradient-to-br from-[#F5D565] via-[#FFE27A] to-[#F59E0B] text-[#161242] border-[#161242]'
                : 'bg-gradient-to-br from-[#31277A] to-[#161242] text-[#FFFDF5] border-[#E11D48]'
            }`}
          >
            <div className="inline-flex items-center justify-center mb-1 animate-hammer-drop">
              <Gavel className="w-8 h-8" />
            </div>
            <div className="font-poster text-3xl sm:text-4xl tracking-wider leading-none">
              {hammerPopup.outcome === 'sold' ? 'SOLD!' : 'UNSOLD'}
            </div>
            <div className="font-display text-xl font-extrabold mt-1">
              {hammerPopup.playerName}
            </div>
            {hammerPopup.outcome === 'sold' && hammerPopup.teamShort && hammerPopup.priceLakhs && (
              <div className="font-mono text-sm font-bold mt-1">
                {hammerPopup.teamShort} · {formatLakhs(hammerPopup.priceLakhs)}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Auction Room Header + Room Switcher */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-[#A31C24] dark:text-[#F5D565]">
            {wsConnected ? (
              <Wifi className="w-3.5 h-3.5 text-[#10B981]" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 text-amber-500" />
            )}
            Live Broadcast Auction Table · Dynamic IPL Bid Ladder
          </p>
          <h1 className="font-poster text-2xl sm:text-4xl text-[#19144A] dark:text-[#FFFDF5] tracking-wide mt-1">
            {auction.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            aria-label={soundEnabled ? 'Mute auction sounds' : 'Enable auction sounds'}
            className="w-9 h-9 rounded-full border border-[#19144A]/20 dark:border-[#F5D565]/40 bg-white dark:bg-[#231C5E] text-[#19144A] dark:text-[#F5D565] flex items-center justify-center cursor-pointer"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
          {!user && (
            <button
              type="button"
              onClick={onRequestSignIn}
              className="mi-btn-gold h-9 px-4 rounded-full font-display font-extrabold text-sm tracking-wide cursor-pointer"
            >
              Sign In to Bid
            </button>
          )}
          <span className="px-3.5 py-1.5 rounded-full bg-[#E11D48]/15 border border-[#E11D48]/40 text-[#E11D48] dark:text-[#F5D565] font-mono text-xs font-bold uppercase">
            {auction.status}
          </span>
        </div>
      </div>

      {/* Multi-Room Switcher Strip */}
      {rooms.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          {rooms.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRoomId(r.id)}
              className={`px-4 py-2 rounded-full text-xs font-bold transition-all cursor-pointer ${
                roomId === r.id
                  ? 'bg-[#F5D565] text-[#161242] shadow-md'
                  : 'mi-btn-outline'
              }`}
            >
              {r.title.replace('Krikbuzz ', '')}{' '}
              <span className="font-mono opacity-75 ml-1">
                ({r.soldCount}/{r.totalPlayers})
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Room Broadcast KPI Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="mi-card rounded-2xl px-4 py-3">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-[#DDD6FE]/65">
            Sold / Total Lots
          </div>
          <div className="font-poster text-2xl text-[#19144A] dark:text-[#F5D565] tabular-nums">
            {soldCount}/{auction.players.length}
          </div>
        </div>
        <div className="mi-card rounded-2xl px-4 py-3">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-[#DDD6FE]/65">
            Total Spent
          </div>
          <div className="font-poster text-2xl text-[#19144A] dark:text-[#DCF29B] tabular-nums">
            {formatLakhs(totalSpentLakhs)}
          </div>
        </div>
        <div className="mi-card rounded-2xl px-4 py-3">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-[#DDD6FE]/65">
            Unsold Pool
          </div>
          <div className="font-poster text-2xl text-[#E11D48] tabular-nums">
            {unsoldCount}
          </div>
        </div>
        <div className="mi-card rounded-2xl px-4 py-3">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-[#DDD6FE]/65">
            Current Step
          </div>
          <div className="font-poster text-2xl text-[#3B82F6] dark:text-[#A78BFA] tabular-nums">
            +{formatLakhs(baseIncrement)}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/50 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-200">
          {error}
        </div>
      )}

      {/* === REAL HORSESHOE AUCTION TABLE FLOOR === */}
      <section className="relative overflow-hidden rounded-3xl border-2 border-[#F5D565]/45 bg-[#19144A] text-[#FFFDF5] p-5 sm:p-8 shadow-[0_28px_65px_-22px_rgba(22,18,66,0.9)]">
        <div className="absolute -right-24 -top-24 w-80 h-80 rounded-full mi-mandala-ring opacity-30 pointer-events-none" />
        <div className="absolute -left-24 -bottom-24 w-72 h-72 rounded-full mi-mandala-ring opacity-20 pointer-events-none" />

        <div className="relative z-10 grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Center Stage Podium (Player on the Block) */}
          <div className="xl:col-span-8 space-y-5">
            {currentLot ? (
              <div className="rounded-2xl border-2 border-[#F5D565]/55 bg-gradient-to-br from-[#231C5E] via-[#1B154D] to-[#161242] p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs uppercase tracking-widest text-[#F5D565]">
                    <Gavel className="w-4 h-4" />
                    <span>Lot #{currentLot.lotOrder}</span>
                    <span className="px-2 py-0.5 rounded-full bg-[#F5D565]/20 text-[10px] font-bold">
                      {currentLot.categorySet}
                    </span>
                    {currentLot.country !== 'India' && (
                      <span className="px-2 py-0.5 rounded-full bg-[#E11D48]/30 text-[#FFFDF5] text-[10px] font-bold">
                        Overseas
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs text-[#DDD6FE]">
                      Base {formatLakhs(currentLot.basePriceLakhs)}
                    </span>
                    <span
                      title={awaitingFirstBid ? 'Countdown starts once the first bid is placed' : undefined}
                      className={`font-poster text-lg sm:text-xl px-3.5 py-1 rounded-full tabular-nums border-2 whitespace-nowrap ${
                        awaitingFirstBid
                          ? 'bg-[#10B981]/20 border-[#10B981]/70 text-[#DCF29B]'
                          : secondsLeft <= 6 && secondsLeft > 0
                            ? 'bg-[#E11D48] border-[#F5D565] text-[#FFFDF5]'
                            : 'bg-[#161242] border-[#F5D565]/40 text-[#F5D565]'
                      }`}
                    >
                      {awaitingFirstBid ? 'OPEN' : auction.status === 'paused' ? 'PAUSED' : `${secondsLeft}s`}
                    </span>
                  </div>
                </div>

                {/* Countdown Bar */}
                <div className="h-1.5 w-full rounded-full bg-[#110D35] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      awaitingFirstBid
                        ? 'bg-[#10B981]/75'
                        : secondsLeft <= 6
                          ? 'bg-[#E11D48]'
                          : 'bg-[#F5D565]'
                    }`}
                    style={{
                      width: awaitingFirstBid
                        ? '100%'
                        : `${Math.min(100, (secondsLeft / 28) * 100)}%`,
                    }}
                  />
                </div>
                {awaitingFirstBid && (
                  <p className="text-[11px] font-mono text-[#DCF29B]/90">
                    Waiting for opening bid · 28s hammer timer starts on the first paddle raise
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
                  <div className="sm:col-span-7 space-y-2">
                    <div className="text-xs font-mono uppercase tracking-wider text-[#DCF29B]">
                      {currentLot.country} · {currentLot.role} · {currentLot.bowlingStyle}
                    </div>
                    <h2 className="font-poster text-3xl sm:text-5xl tracking-wide text-[#FFFDF5] leading-tight">
                      {currentLot.name}
                    </h2>
                    <div className="grid grid-cols-4 gap-2 pt-2">
                      <div className="rounded-xl bg-[#161242]/80 border border-[#F5D565]/20 p-2 text-center">
                        <div className="text-[9px] font-mono uppercase text-[#DDD6FE]/65">OVR</div>
                        <div className="font-poster text-lg text-[#F5D565] tabular-nums">{currentLot.rating}</div>
                      </div>
                      <div className="rounded-xl bg-[#161242]/80 border border-[#F5D565]/20 p-2 text-center">
                        <div className="text-[9px] font-mono uppercase text-[#DDD6FE]/65">MAT</div>
                        <div className="font-poster text-lg text-[#FFFDF5] tabular-nums">{currentLot.matchesPlayed}</div>
                      </div>
                      <div className="rounded-xl bg-[#161242]/80 border border-[#F5D565]/20 p-2 text-center">
                        <div className="text-[9px] font-mono uppercase text-[#DDD6FE]/65">
                          {currentLot.role === 'Bowler' ? 'WKTS' : 'AVG'}
                        </div>
                        <div className="font-poster text-lg text-[#FFFDF5] tabular-nums">
                          {currentLot.role === 'Bowler' ? currentLot.wickets : currentLot.battingAvg}
                        </div>
                      </div>
                      <div className="rounded-xl bg-[#161242]/80 border border-[#F5D565]/20 p-2 text-center">
                        <div className="text-[9px] font-mono uppercase text-[#DDD6FE]/65">
                          {currentLot.role === 'Bowler' ? 'ECON' : 'SR'}
                        </div>
                        <div className="font-poster text-lg text-[#DCF29B] tabular-nums">
                          {currentLot.role === 'Bowler' ? currentLot.economy : currentLot.strikeRate}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Highest Bid Crown Display */}
                  <div className="sm:col-span-5 rounded-2xl bg-[#110D35] border-2 border-[#F5D565]/60 p-5 text-center space-y-2">
                    <div className="font-mono text-[10px] uppercase tracking-widest text-[#DDD6FE]/75">
                      {highestTeam ? 'Highest Paddle Raised' : 'Opening Call'}
                    </div>
                    <div className="font-poster text-4xl text-[#F5D565] tabular-nums">
                      {formatLakhs(auction.currentBidLakhs)}
                    </div>
                    {highestTeam ? (
                      <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#31277A] border border-[#F5D565]/50 text-xs font-extrabold">
                        <Crown className="w-3.5 h-3.5 text-[#F5D565]" />
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: highestTeam.color }}
                        />
                        {highestTeam.name}
                      </div>
                    ) : (
                      <div className="text-xs text-[#DDD6FE]/65">Waiting for opening bid...</div>
                    )}
                    <div className="text-[10px] font-mono text-[#DCF29B]">
                      {currentLotBids.length} bid{currentLotBids.length === 1 ? '' : 's'} on this lot
                    </div>
                  </div>
                </div>

                {/* Live Bidding Control Bar */}
                {myTeam ? (
                  <div className="pt-4 border-t border-[#F5D565]/25 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-[#DDD6FE]">
                      Your Desk: <strong className="text-[#F5D565]">{myTeam.name}</strong> · Purse{' '}
                      <span className="font-mono font-bold text-[#DCF29B]">
                        {formatLakhs(myTeam.purseRemainingLakhs)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busy || auction.status !== 'live' || isMyTeamLeading}
                        onClick={() => void handleBid(myTeam.id, baseIncrement)}
                        className="mi-btn-gold h-11 px-5 rounded-full font-display font-extrabold text-base tracking-wide cursor-pointer disabled:opacity-45"
                      >
                        {isMyTeamLeading ? 'YOU LEAD BID' : `BID ${formatLakhs(nextBidAmount)}`}
                      </button>
                      {!isMyTeamLeading && auction.currentBidderTeamId !== null && quickIncrements.slice(1).map((inc) => (
                        <button
                          key={inc}
                          type="button"
                          disabled={busy || auction.status !== 'live'}
                          onClick={() => void handleBid(myTeam.id, inc)}
                          className="h-11 px-4 rounded-full border-2 border-[#F5D565]/50 text-[#F5D565] hover:bg-[#F5D565]/15 font-mono text-xs font-bold cursor-pointer disabled:opacity-45"
                        >
                          +{formatLakhs(inc)}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="pt-4 border-t border-[#F5D565]/25 text-xs text-[#F5D565]">
                    Claim any available franchise seat at the Auction Table below to raise your paddle!
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border-2 border-[#F5D565]/40 bg-[#231C5E] p-10 text-center space-y-3">
                <Gavel className="w-10 h-10 text-[#F5D565] mx-auto" />
                <h2 className="font-poster text-3xl text-[#F5D565]">All Lots Complete!</h2>
                <p className="text-sm text-[#DDD6FE] max-w-md mx-auto">
                  Review final franchise squads below, launch your bought team into the 3D League, or have an admin start an Accelerated Unsold Round.
                </p>
              </div>
            )}

            {/* === PHYSICAL HORSESHOE SEATING TABLE (ALL FRANCHISES) === */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-poster text-lg text-[#F5D565] tracking-wide flex items-center gap-2">
                  <Users className="w-4 h-4" /> Franchise Bidding Table ({auction.teams.length} Desks)
                </h3>
                <span className="font-mono text-[10px] uppercase tracking-wider text-[#DDD6FE]/70">
                  Click a desk to inspect squad
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {auction.teams.map((t) => {
                  const isMine = user?.id === t.ownerUserId;
                  const isLeading = auction.currentBidderTeamId === t.id;
                  const pursePct = Math.round((t.purseRemainingLakhs / t.purseTotalLakhs) * 100);
                  const squad = getTeamSquad(t.id);
                  const slotsLeft = Math.max(1, t.maxSquadSize - t.squadCount);
                  const avgPerSlot = Math.floor(t.purseRemainingLakhs / slotsLeft);
                  const roles = countRoles(squad);

                  return (
                    <div
                      key={t.id}
                      onClick={() => setInspectTeamId(t.id)}
                      className={`rounded-2xl p-4 space-y-2.5 border-2 transition-all cursor-pointer ${
                        isLeading
                          ? 'bg-[#31277A] border-[#F5D565] shadow-[0_0_24px_-4px_rgba(245,213,101,0.55)] -translate-y-0.5'
                          : isMine
                            ? 'bg-[#231C5E] border-[#DCF29B]/70'
                            : inspectTeamId === t.id
                              ? 'bg-[#231C5E] border-[#F5D565]/60'
                              : 'bg-[#161242]/80 border-[#F5D565]/20 hover:border-[#F5D565]/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-3 h-3 rounded-full shrink-0"
                              style={{ backgroundColor: t.color }}
                            />
                            <span className="font-poster text-sm text-[#FFFDF5] truncate">
                              {t.name}
                            </span>
                          </div>
                          <div className="text-[10px] font-mono text-[#DDD6FE]/70 mt-0.5 truncate">
                            {t.ownerName ? `Owner: ${t.ownerName}` : 'Seat Open'} · {t.squadCount}/{t.maxSquadSize}
                          </div>
                        </div>
                        {isLeading && (
                          <span className="px-2 py-0.5 rounded-full bg-[#F5D565] text-[#161242] font-mono text-[9px] font-extrabold uppercase flex items-center gap-1 shrink-0">
                            <Crown className="w-2.5 h-2.5" /> LEAD
                          </span>
                        )}
                      </div>

                      <div className="flex items-baseline justify-between">
                        <span className="font-poster text-xl text-[#F5D565] tabular-nums">
                          {formatLakhs(t.purseRemainingLakhs)}
                        </span>
                        <span className="font-mono text-[10px] text-[#DCF29B] tabular-nums">
                          Avg {formatLakhs(avgPerSlot)}/slot
                        </span>
                      </div>

                      <div className="h-1.5 rounded-full bg-[#110D35] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${pursePct}%`, backgroundColor: t.color }}
                        />
                      </div>

                      <div className="flex items-center justify-between text-[9px] font-mono text-[#DDD6FE]/75">
                        <span>BAT {roles.bat}</span>
                        <span>WK {roles.wk}</span>
                        <span>AR {roles.ar}</span>
                        <span>BWL {roles.bowl}</span>
                        <span className="text-[#FDE68A]">OS {roles.os}</span>
                      </div>

                      <div className="flex items-center gap-1.5 pt-1" onClick={(e) => e.stopPropagation()}>
                        {!isMine && (!t.ownerUserId || user?.role === 'admin') && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleClaimTeam(t.id)}
                            className="flex-1 h-8 rounded-full border border-[#F5D565]/50 text-[#F5D565] hover:bg-[#F5D565]/15 text-[11px] font-bold cursor-pointer"
                          >
                            Claim Desk
                          </button>
                        )}
                        {isMine && (
                          <button
                            type="button"
                            disabled={busy || !currentLot || auction.status !== 'live' || isLeading}
                            onClick={() => void handleBid(t.id)}
                            className="flex-1 mi-btn-gold h-8 rounded-full text-[11px] font-extrabold cursor-pointer disabled:opacity-45"
                          >
                            {isLeading ? 'Leading' : 'Raise Paddle'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Side inside Table: Selected Franchise Squad Drawer + Admin Auctioneer Desk */}
          <div className="xl:col-span-4 space-y-4">
            {/* Auctioneer Control Podium (Admin only) */}
            {user?.role === 'admin' && (
              <section className="rounded-2xl border-2 border-[#F5D565]/45 bg-[#161242] p-4 space-y-3">
                <div className="font-poster text-base text-[#F5D565] tracking-wide flex items-center gap-2">
                  <Gavel className="w-4 h-4" /> Auctioneer Podium
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busy || !auction.currentBidderTeamId}
                    onClick={() => void handleHammer('sell')}
                    className="mi-btn-gold h-9 rounded-full font-display font-extrabold text-sm cursor-pointer disabled:opacity-40"
                  >
                    HAMMER SOLD
                  </button>
                  <button
                    type="button"
                    disabled={busy || !currentLot}
                    onClick={() => void handleHammer('unsold')}
                    className="mi-btn-crimson h-9 rounded-full font-display font-extrabold text-sm cursor-pointer disabled:opacity-40"
                  >
                    UNSOLD
                  </button>
                  <button
                    type="button"
                    disabled={busy || !currentLot || auction.status !== 'live'}
                    onClick={() => void handleHammer('rival_bid')}
                    className="col-span-2 h-9 rounded-full border border-[#DCF29B]/55 text-[#DCF29B] hover:bg-[#DCF29B]/10 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> Test Rival Desk Bid (Solo Sim)
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleHammer('next')}
                    className="mi-btn-outline h-8 rounded-full text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <SkipForward className="w-3 h-3" /> Next Lot
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleHammer(auction.status === 'paused' ? 'resume' : 'pause')}
                    className="mi-btn-outline h-8 rounded-full text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    {auction.status === 'paused' ? (
                      <>
                        <Play className="w-3 h-3" /> Resume
                      </>
                    ) : (
                      <>
                        <Pause className="w-3 h-3" /> Pause
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={busy || unsoldCount === 0}
                    onClick={() => void handleHammer('reauction_unsold')}
                    className="col-span-2 h-8 rounded-full border border-[#A78BFA]/50 text-[#DDD6FE] hover:bg-[#A78BFA]/15 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <RefreshCw className="w-3 h-3" /> Accelerated Unsold Round ({unsoldCount})
                  </button>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleHammer('reset')}
                  className="w-full h-8 rounded-full border border-red-400/50 text-red-300 text-[11px] font-bold flex items-center justify-center gap-1 hover:bg-red-500/10 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> Reset Room & Purses
                </button>
              </section>
            )}

            {/* Inspected Franchise Squad Card */}
            {inspectedTeam && (() => {
              const squad = getTeamSquad(inspectedTeam.id);
              return (
                <section className="rounded-2xl border border-[#F5D565]/35 bg-[#161242] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-wider text-[#DDD6FE]/65">
                        Squad Locker Room
                      </div>
                      <h3 className="font-poster text-lg text-[#F5D565] flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: inspectedTeam.color }}
                        />
                        {inspectedTeam.name}
                      </h3>
                    </div>
                    <span className="font-mono text-xs text-[#DCF29B] font-bold">
                      {squad.length}/{inspectedTeam.maxSquadSize}
                    </span>
                  </div>

                  {squad.length === 0 ? (
                    <p className="text-xs text-[#DDD6FE]/60 py-4 text-center">
                      No players bought yet for {inspectedTeam.shortName}.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-52 overflow-y-auto broadcast-scroll pr-1">
                      {squad.map((p) => (
                        <div
                          key={p.id}
                          className="rounded-xl bg-[#231C5E]/80 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-[#FFFDF5] truncate">{p.name}</div>
                            <div className="text-[10px] text-[#DDD6FE]/65">
                              {p.role} · {p.country}
                            </div>
                          </div>
                          <span className="font-mono font-bold text-[#F5D565] shrink-0">
                            {formatLakhs(p.soldPriceLakhs ?? p.basePriceLakhs)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {onLaunchAuctionSquad && squad.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        onLaunchAuctionSquad({
                          teamName: inspectedTeam.name,
                          teamShort: inspectedTeam.shortName,
                          color: inspectedTeam.color,
                          playerNames: squad.map((s) => s.name),
                          playerIds: squad.map((s) => s.playerRefId || '').filter(Boolean),
                        })
                      }
                      className="w-full mi-btn-crimson h-10 rounded-full font-display font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Gamepad2 className="w-4 h-4" /> Play 3D with {inspectedTeam.shortName} Squad →
                    </button>
                  )}
                </section>
              );
            })()}

            {/* Live Bid Ledger */}
            <section className="rounded-2xl border border-[#F5D565]/25 bg-[#161242] p-4 space-y-2.5">
              <h3 className="font-poster text-base text-[#FFFDF5] tracking-wide">
                Live Bid Ledger
              </h3>
              <div className="space-y-1.5 max-h-60 overflow-y-auto broadcast-scroll pr-1">
                {auction.recentBids.length === 0 ? (
                  <p className="text-xs text-[#DDD6FE]/60 py-5 text-center">
                    No bids placed yet in this room.
                  </p>
                ) : (
                  auction.recentBids.map((b) => (
                    <div
                      key={b.id}
                      className="rounded-xl bg-[#231C5E]/70 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: b.teamColor }}
                        />
                        <div className="truncate">
                          <span className="font-bold text-[#FFFDF5]">{b.teamShort}</span>
                          <span className="text-[#DDD6FE]/65 ml-1.5">{b.bidderName}</span>
                        </div>
                      </div>
                      <span className="font-mono font-bold text-[#F5D565] tabular-nums shrink-0">
                        {formatLakhs(b.amountLakhs)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </div>
      </section>

      {/* === PLAYER POOL EXPLORER & ADMIN ADD PLAYER === */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className={`${user?.role === 'admin' ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(['upcoming', 'sold', 'unsold'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setPoolTab(tab)}
                  className={`px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider cursor-pointer ${
                    poolTab === tab ? 'bg-[#F5D565] text-[#161242]' : 'mi-btn-outline'
                  }`}
                >
                  {tab} ({auction.players.filter((p) => p.status === tab).length})
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search player or country..."
                className="h-9 pl-8 pr-3 rounded-full border border-[#19144A]/20 dark:border-[#F5D565]/30 bg-white dark:bg-[#161242] text-xs text-[#19144A] dark:text-[#FFFDF5] w-56"
              />
            </div>
          </div>

          {/* Category Set Chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            {SET_FILTERS.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSetFilter(cat)}
                className={`px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer transition-colors ${
                  setFilter === cat
                    ? 'bg-[#E11D48] text-[#FFFDF5]'
                    : 'bg-[#19144A]/10 dark:bg-[#231C5E] text-[#19144A] dark:text-[#DDD6FE] hover:bg-[#F5D565]/20'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="mi-card rounded-2xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#19144A]/5 dark:bg-[#161242]/85 text-[11px] font-mono uppercase tracking-wider text-slate-600 dark:text-[#F5D565]/80">
                <tr>
                  <th className="text-left py-3 px-4">Lot</th>
                  <th className="text-left py-3 px-2">Player</th>
                  <th className="text-left py-3 px-2">Set / Role</th>
                  <th className="text-right py-3 px-2">OVR</th>
                  <th className="text-right py-3 px-4">{poolTab === 'sold' ? 'Sold For' : 'Base'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#19144A]/10 dark:divide-[#F5D565]/12">
                {filteredPool.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-xs text-slate-500 dark:text-[#DDD6FE]/60">
                      No players match your filter.
                    </td>
                  </tr>
                ) : (
                  filteredPool.map((p) => (
                    <tr key={p.id} className="hover:bg-[#F5D565]/10 dark:hover:bg-[#31277A]/45">
                      <td className="py-3 px-4 font-mono text-xs text-slate-500 dark:text-[#DDD6FE]/60">
                        #{p.lotOrder}
                      </td>
                      <td className="py-3 px-2 font-bold text-[#19144A] dark:text-[#FFFDF5]">
                        {p.name}
                        <span className="block text-[11px] font-normal text-slate-500 dark:text-[#DDD6FE]/65">
                          {p.country}
                          {p.soldToTeamShort ? ` · Sold to ${p.soldToTeamShort}` : ''}
                        </span>
                      </td>
                      <td className="py-3 px-2 text-xs text-slate-600 dark:text-[#DDD6FE]/80">
                        <span className="font-semibold text-[#A31C24] dark:text-[#F5D565]">{p.categorySet}</span>
                        <span className="block text-[10px] opacity-75">{p.role}</span>
                      </td>
                      <td className="py-3 px-2 text-right font-mono text-xs font-bold tabular-nums text-[#3B82F6] dark:text-[#DCF29B]">
                        {p.rating}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-[#19144A] dark:text-[#F5D565]">
                        {formatLakhs(p.soldPriceLakhs ?? p.basePriceLakhs)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Admin Custom Player Entry */}
        {user?.role === 'admin' && (
          <aside className="lg:col-span-4 mi-card rounded-2xl p-5 space-y-3 border-2 border-[#F5D565]/35">
            <div className="font-poster text-lg text-[#19144A] dark:text-[#F5D565] tracking-wide">
              Add Player to Pool
            </div>
            <form onSubmit={handleAddPlayer} className="space-y-2.5">
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Player full name"
                required
                className="w-full h-9 rounded-xl border border-slate-300 dark:border-[#F5D565]/30 bg-white dark:bg-[#161242] px-3 text-xs text-slate-900 dark:text-white"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={newCountry}
                  onChange={(e) => setNewCountry(e.target.value)}
                  placeholder="Country"
                  className="h-9 rounded-xl border border-slate-300 dark:border-[#F5D565]/30 bg-white dark:bg-[#161242] px-3 text-xs text-slate-900 dark:text-white"
                />
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as typeof newRole)}
                  className="h-9 rounded-xl border border-slate-300 dark:border-[#F5D565]/30 bg-white dark:bg-[#161242] px-2 text-xs text-slate-900 dark:text-white"
                >
                  <option value="Batter">Batter</option>
                  <option value="Bowler">Bowler</option>
                  <option value="All-Rounder">All-Rounder</option>
                  <option value="Wicketkeeper">Wicketkeeper</option>
                </select>
              </div>
              <input
                value={newBowlingStyle}
                onChange={(e) => setNewBowlingStyle(e.target.value)}
                placeholder="Bowling style (e.g. Left-arm fast)"
                className="w-full h-9 rounded-xl border border-slate-300 dark:border-[#F5D565]/30 bg-white dark:bg-[#161242] px-3 text-xs text-slate-900 dark:text-white"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={20}
                  max={500}
                  value={newBaseLakhs}
                  onChange={(e) => setNewBaseLakhs(Number(e.target.value) || 100)}
                  placeholder="Base (Lakhs)"
                  className="h-9 rounded-xl border border-slate-300 dark:border-[#F5D565]/30 bg-white dark:bg-[#161242] px-3 text-xs text-slate-900 dark:text-white"
                />
                <input
                  type="number"
                  min={600}
                  max={999}
                  value={newRating}
                  onChange={(e) => setNewRating(Number(e.target.value) || 800)}
                  placeholder="Rating"
                  className="h-9 rounded-xl border border-slate-300 dark:border-[#F5D565]/30 bg-white dark:bg-[#161242] px-3 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full mi-btn-gold h-9 rounded-full text-xs font-extrabold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Lot to Auction
              </button>
            </form>
          </aside>
        )}
      </div>
    </div>
  );
}
