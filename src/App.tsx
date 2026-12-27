import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Gamepad2,
  Gavel,
  Home,
  LogOut,
  Menu,
  Moon,
  Radio,
  Sun,
} from 'lucide-react';
import { AdminConsoleView } from './components/AdminConsoleView';
import { AuctionRoomView, type AuctionSquadLaunchPayload } from './components/AuctionRoomView';
import { AuthModal } from './components/AuthModal';
import { CricketStadium3D } from './components/CricketStadium3D';
import { LandingView } from './components/LandingView';
import { LiveMatchCentre } from './components/LiveMatchCentre';
import { MoodIndigoMenu, type AppViewName } from './components/MoodIndigoMenu';
import { MoodIndigoSplash } from './components/MoodIndigoSplash';
import { RankingsFixturesView } from './components/RankingsFixturesView';
import { ShareModal } from './components/ShareModal';
import { api, setAuthToken } from './lib/api';
import { signOutFirebase } from './lib/firebase';
import type {
  MatchListItem,
  MatchSnapshotState,
  RankingsPayload,
  UserProfile,
} from './shared/types';

function parseRouteFromLocation(): { view: AppViewName; matchId: string } {
  if (typeof window === 'undefined') return { view: 'home', matchId: 'demo' };
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/live') return { view: 'live', matchId: 'demo' };
  if (path.startsWith('/live/')) {
    const id = decodeURIComponent(path.slice('/live/'.length)).trim();
    return { view: 'live', matchId: id || 'demo' };
  }
  if (path === '/game') return { view: 'game', matchId: 'demo' };
  if (path === '/auction') return { view: 'auction', matchId: 'demo' };
  if (path === '/fixtures') return { view: 'fixtures', matchId: 'demo' };
  if (path === '/rankings') return { view: 'rankings', matchId: 'demo' };
  if (path === '/admin') return { view: 'admin', matchId: 'demo' };
  return { view: 'home', matchId: 'demo' };
}

function buildPathForRoute(view: AppViewName, matchId: string): string {
  if (view === 'home') return '/';
  if (view === 'live') return matchId && matchId !== 'demo' ? `/live/${encodeURIComponent(matchId)}` : '/live';
  return `/${view}`;
}

export default function App() {
  const initialRoute = parseRouteFromLocation();
  const [view, setView] = useState<AppViewName>(initialRoute.view);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showSplash, setShowSplash] = useState<boolean>(() => {
    try {
      return !sessionStorage.getItem('mi-splash-seen');
    } catch {
      return false;
    }
  });
  const [activeMatchId, setActiveMatchId] = useState<string>(initialRoute.matchId);
  const [matches, setMatches] = useState<MatchListItem[]>([]);
  const [rankings, setRankings] = useState<RankingsPayload | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [shareSnapshot, setShareSnapshot] = useState<MatchSnapshotState | null>(null);
  const [auctionSquad, setAuctionSquad] = useState<AuctionSquadLaunchPayload | null>(null);
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof document === 'undefined') return true;
    return document.documentElement.classList.contains('dark');
  });

  const dismissSplash = useCallback(() => {
    setShowSplash(false);
    try {
      sessionStorage.setItem('mi-splash-seen', '1');
    } catch {
      // ignore
    }
  }, []);

  const toggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      if (next) {
        document.documentElement.classList.add('dark');
        try {
          localStorage.setItem('krikbuzz-theme', 'dark');
        } catch {
          // ignore
        }
      } else {
        document.documentElement.classList.remove('dark');
        try {
          localStorage.setItem('krikbuzz-theme', 'light');
        } catch {
          // ignore
        }
      }
      if (user) {
        void api.savePreferences({ theme: next ? 'dark' : 'light' }).catch(() => undefined);
      }
      return next;
    });
  };

  // Load persisted user preferences on sign-in
  useEffect(() => {
    if (!user) return;
    void api
      .getPreferences()
      .then((res) => {
        if (res.preferences.theme === 'light') {
          document.documentElement.classList.remove('dark');
          setIsDark(false);
        } else if (res.preferences.theme === 'dark') {
          document.documentElement.classList.add('dark');
          setIsDark(true);
        }
      })
      .catch(() => undefined);
  }, [user]);

  const matchesInFlightRef = useRef(false);
  const matchesBackoffMsRef = useRef(0);
  const matchesNextAllowedAtRef = useRef(0);

  const loadMatches = useCallback(async (opts?: { force?: boolean }) => {
    if (matchesInFlightRef.current) return;
    if (!opts?.force && Date.now() < matchesNextAllowedAtRef.current) return;
    matchesInFlightRef.current = true;
    try {
      const res = await api.listMatches();
      setMatches(res.matches);
      matchesBackoffMsRef.current = 0;
      matchesNextAllowedAtRef.current = 0;
    } catch (err) {
      const apiErr = err as Error & { status?: number; retryAfterMs?: number };
      if (apiErr?.status === 429) {
        const nextBackoff =
          apiErr.retryAfterMs ??
          (matchesBackoffMsRef.current > 0 ? Math.min(60_000, matchesBackoffMsRef.current * 2) : 15_000);
        matchesBackoffMsRef.current = nextBackoff;
        matchesNextAllowedAtRef.current = Date.now() + nextBackoff;
      } else {
        console.error('Failed to load matches:', err);
      }
    } finally {
      matchesInFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    void loadMatches({ force: true });
    void api
      .rankings()
      .then(setRankings)
      .catch(() => undefined);

    // Restore authenticated session (email or Google) from secure HttpOnly cookie on reload
    void api
      .session()
      .then((res) => {
        if (res?.user) setUser(res.user);
      })
      .catch(() => {
        // guest user or expired session
      });

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
  }, [loadMatches]);

  // Sync browser Back / Forward buttons with SPA view state
  useEffect(() => {
    const onPopState = () => {
      const next = parseRouteFromLocation();
      setView(next.view);
      setActiveMatchId(next.matchId);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (view === 'live') return;
    const intervalMs = view === 'game' || view === 'auction' || view === 'admin' ? 30_000 : 15_000;
    const timer = setInterval(() => {
      if (document.hidden) return;
      void loadMatches();
    }, intervalMs);
    const onVisibility = () => {
      if (!document.hidden) void loadMatches();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [view, loadMatches]);

  const handleOpenMatch = (matchId: string) => {
    setActiveMatchId(matchId);
    setView('live');
    const targetPath = buildPathForRoute('live', matchId);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ view: 'live', matchId }, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigate = (nextView: AppViewName) => {
    setView(nextView);
    const targetPath = buildPathForRoute(nextView, activeMatchId);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ view: nextView, matchId: activeMatchId }, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSnapshotChange = useCallback((nextSnap: MatchSnapshotState) => {
    setMatches((prev) =>
      prev.map((m) => (m.id === nextSnap.matchId ? { ...m, snapshot: nextSnap } : m)),
    );
  }, []);

  const handleSignOut = async () => {
    setAuthToken(null);
    setUser(null);
    try {
      await api.logout();
    } catch {
      // ignore
    }
    try {
      await signOutFirebase();
    } catch {
      // ignore
    }
  };

  const demoMatch = matches.find((m) => m.id === 'demo');
  const demoSnap = demoMatch?.snapshot;
  const demoInn = demoSnap ? demoSnap.innings[demoSnap.currentInnings - 1] : null;

  return (
    <div className="min-h-screen mi-bg-canvas text-[#19144A] dark:text-[#FFFDF5] flex flex-col">
      {showSplash && <MoodIndigoSplash onDone={dismissSplash} />}

      {/* Mood Indigo Signature Top Header */}
      <header className="sticky top-0 z-40 border-b border-[#19144A]/12 dark:border-[#F5D565]/25 bg-[#FFFDF5]/95 dark:bg-[#161242]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-2.5 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Open navigation menu"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg border-2 border-[#19144A]/20 dark:border-[#F5D565]/50 text-[#19144A] dark:text-[#F5D565] hover:bg-[#F5D565] hover:text-[#161242] flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>

            <button
              type="button"
              onClick={() => handleNavigate('home')}
              className="font-poster text-sm sm:text-xl tracking-wide sm:tracking-wider text-[#19144A] dark:text-[#FFFDF5] whitespace-nowrap truncate cursor-pointer"
            >
              KRIKBUZZ <span className="text-[#E11D48] dark:text-[#F5D565]">LIVE</span>
            </button>
          </div>

          <nav className="hidden lg:flex items-center gap-5 text-xs font-extrabold uppercase tracking-wider text-[#19144A]/75 dark:text-[#DDD6FE]">
            {(
              [
                { id: 'home', label: 'Home' },
                { id: 'live', label: 'Live' },
                { id: 'game', label: '3D Cricket' },
                { id: 'auction', label: 'Auction' },
                { id: 'fixtures', label: 'Fixtures' },
                { id: 'rankings', label: 'Rankings' },
                { id: 'admin', label: 'Admin' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-all cursor-pointer ${
                  view === item.id
                    ? 'border-[#E11D48] dark:border-[#F5D565] text-[#E11D48] dark:text-[#F5D565]'
                    : 'border-transparent hover:text-[#E11D48] dark:hover:text-[#F5D565]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="h-8 sm:h-9 px-2.5 sm:px-3.5 rounded-full border-2 border-[#19144A]/20 dark:border-[#F5D565]/45 text-[11px] sm:text-xs font-bold text-[#19144A] dark:text-[#F5D565] hover:bg-[#F5D565]/15 flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span className="max-w-[72px] sm:max-w-[96px] truncate">{user.name}</span>
                <LogOut className="w-3.5 h-3.5 shrink-0" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthOpen(true)}
                className="mi-btn-gold h-8 sm:h-9 px-2.5 sm:px-4 rounded-full font-display font-extrabold text-[11px] sm:text-sm tracking-wide whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span className="sm:hidden">LOGIN</span>
                <span className="hidden sm:inline">REGISTER / LOGIN</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Live Broadcast Ticker Ribbon */}
      <div className="border-b border-[#19144A]/10 dark:border-[#F5D565]/18 bg-[#19144A]/5 dark:bg-[#110D35]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 overflow-x-auto no-scrollbar min-w-0">
            {demoMatch && (
              <button
                type="button"
                onClick={() => handleOpenMatch(demoMatch.id)}
                className="flex items-center gap-2 text-xs whitespace-nowrap shrink-0 cursor-pointer group"
              >
                <span className="inline-block w-2 h-2 rounded-full bg-[#10B981] animate-pulse" />
                <span className="font-mono font-bold text-[#B45309] dark:text-[#F5D565]">
                  {demoMatch.isDemo ? 'DEMO' : 'LIVE'}
                </span>
                <span className="text-[#19144A] dark:text-[#FFFDF5] font-semibold group-hover:text-[#F5D565]">
                  {demoMatch.shortTitle}
                </span>
                <span className="font-mono font-bold tabular-nums text-[#E11D48] dark:text-[#DCF29B]">
                  {demoInn ? `${demoInn.battingTeamShort} ${demoInn.runs}/${demoInn.wickets} (${demoInn.overs})` : '0/0'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleNavigate('auction')}
              className="hidden sm:flex items-center gap-1.5 text-xs text-slate-600 dark:text-[#DDD6FE]/80 hover:text-[#F5D565] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span aria-hidden="true">·</span>
              <Gavel className="w-3.5 h-3.5 text-[#F5D565]" />
              <span>Mega Auction Live</span>
            </button>

            <button
              type="button"
              onClick={() => handleNavigate('game')}
              className="hidden md:flex items-center gap-1.5 text-xs text-slate-600 dark:text-[#DDD6FE]/80 hover:text-[#F5D565] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span aria-hidden="true">·</span>
              <Gamepad2 className="w-3.5 h-3.5 text-[#E11D48] dark:text-[#DCF29B]" />
              <span>3D Stadium Game</span>
            </button>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="h-7 px-2.5 rounded-full border border-[#19144A]/20 dark:border-[#F5D565]/40 text-xs font-bold text-[#19144A] dark:text-[#F5D565] hover:bg-[#F5D565]/15 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{isDark ? 'Light' : 'Dark'}</span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 pt-6">
        {view === 'home' && (
          <LandingView
            matches={matches}
            t20Rankings={rankings?.teams.T20 ?? []}
            onOpenMatch={handleOpenMatch}
            onNavigate={handleNavigate}
          />
        )}

        {view === 'live' && (
          <LiveMatchCentre
            matchId={activeMatchId}
            user={user}
            onRequestSignIn={() => setAuthOpen(true)}
            onOpenShare={(snap) => setShareSnapshot(snap)}
            onSnapshotChange={handleSnapshotChange}
          />
        )}

        {view === 'game' && (
          <CricketStadium3D
            user={user}
            auctionSquad={auctionSquad}
            onRequestSignIn={() => setAuthOpen(true)}
          />
        )}

        {view === 'auction' && (
          <AuctionRoomView
            user={user}
            onRequestSignIn={() => setAuthOpen(true)}
            onLaunchAuctionSquad={(payload) => {
              setAuctionSquad(payload);
              handleNavigate('game');
            }}
          />
        )}

        {(view === 'fixtures' || view === 'rankings') && (
          <RankingsFixturesView
            mode={view}
            matches={matches}
            rankings={rankings}
            onOpenMatch={handleOpenMatch}
            onPlay3D={() => handleNavigate('game')}
          />
        )}

        {view === 'admin' && (
          <AdminConsoleView
            user={user}
            onUserUpdated={(u) => setUser(u)}
            onRequestSignIn={() => setAuthOpen(true)}
            onFixturesChanged={() => void loadMatches()}
          />
        )}
      </main>

      {/* Quiet Mood Indigo Footer */}
      <footer className="hidden md:block border-t border-[#19144A]/12 dark:border-[#F5D565]/20 py-6 mt-auto bg-[#FFFDF5]/60 dark:bg-[#110D35]/80">
        <div className="max-w-7xl mx-auto px-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600 dark:text-[#DDD6FE]/75">
          <span>
            <strong className="font-poster text-[#19144A] dark:text-[#F5D565] tracking-wider mr-2">
              KRIKBUZZ LIVE
            </strong>
            Mood Indigo Edition · Real PostgreSQL & WebSocket Sync · Simulated DEMO Feed clearly labelled
          </span>
          <div className="flex items-center gap-5 font-bold">
            <button type="button" onClick={() => handleNavigate('live')} className="hover:text-[#F5D565] cursor-pointer">
              Live
            </button>
            <button type="button" onClick={() => handleNavigate('game')} className="hover:text-[#F5D565] cursor-pointer">
              3D Cricket
            </button>
            <button type="button" onClick={() => handleNavigate('auction')} className="hover:text-[#F5D565] cursor-pointer">
              Auction
            </button>
            <button
              type="button"
              onClick={() => setShowSplash(true)}
              className="hover:text-[#F5D565] cursor-pointer"
            >
              Replay Intro
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Tab Bar (<= 14% aggregate sticky height with header) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 border-t border-[#19144A]/15 dark:border-[#F5D565]/25 bg-[#FFFDF5]/95 dark:bg-[#161242]/95 backdrop-blur-md grid grid-cols-5 items-center"
      >
        {(
          [
            { id: 'home', label: 'Home', Icon: Home },
            { id: 'live', label: 'Live', Icon: Radio },
            { id: 'game', label: '3D Game', Icon: Gamepad2 },
            { id: 'auction', label: 'Auction', Icon: Gavel },
          ] as const
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => handleNavigate(id)}
            className={`h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold cursor-pointer ${
              view === id
                ? 'text-[#E11D48] dark:text-[#F5D565]'
                : 'text-slate-500 dark:text-[#DDD6FE]/70'
            }`}
          >
            <Icon className="w-4 h-4" />
            <span>{label}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          className="h-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold text-slate-500 dark:text-[#DDD6FE]/70 cursor-pointer"
        >
          <Menu className="w-4 h-4" />
          <span>Menu</span>
        </button>
      </nav>

      <MoodIndigoMenu
        open={menuOpen}
        activeView={view}
        isDark={isDark}
        user={user}
        onClose={() => setMenuOpen(false)}
        onNavigate={handleNavigate}
        onToggleTheme={toggleTheme}
        onOpenAuth={() => setAuthOpen(true)}
      />

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={(u) => setUser(u)}
      />

      <ShareModal
        open={Boolean(shareSnapshot)}
        onClose={() => setShareSnapshot(null)}
        snapshot={shareSnapshot}
      />
    </div>
  );
}
