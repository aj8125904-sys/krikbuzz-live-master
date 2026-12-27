import { useRef, useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Gamepad2,
  Gavel,
  Radio,
  Trophy,
} from 'lucide-react';
import { FixtureDetailModal } from './FixtureDetailModal';
import type { MatchListItem, RankingTeamRow } from '../shared/types';
import type { AppViewName } from './MoodIndigoMenu';

const HERO_IMG = '/src/assets/images/hero_cricket_stadium_1798349678987.jpg';
const FIXTURE_IMG = '/src/assets/images/fixture_pitch_aerial_1798349678651.jpg';
const ANALYTICS_IMG = '/src/assets/images/analytics_stadium_booth_1798349679978.jpg';
const TROPHY_IMG = '/src/assets/images/ranking_trophy_spotlight_1798349680924.jpg';

interface LandingViewProps {
  matches: MatchListItem[];
  t20Rankings: RankingTeamRow[];
  onOpenMatch: (matchId: string) => void;
  onNavigate: (view: AppViewName) => void;
}

function ImageWithFallback({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className: string;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div
        className={`${className} bg-gradient-to-br from-[#231C5E] via-[#161242] to-[#31277A] flex items-center justify-center`}
      >
        <Radio className="w-8 h-8 text-[#F5D565]/60" />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

interface PosterSlide {
  id: string;
  title: string;
  eyebrow: string;
  caption: string;
  image: string;
  frameBg: string;
  accentText: string;
  cta: string;
  target: AppViewName;
}

const SHOWCASE_SLIDES: PosterSlide[] = [
  {
    id: 'live-centre',
    title: 'Live Match Centre',
    eyebrow: 'Real-Time WebSocket Feed',
    caption: 'Ball-by-ball commentary, Manhattan & Worm graphs, predictions, fan chat, and grounded Ask the Match AI.',
    image: ANALYTICS_IMG,
    frameBg: 'bg-[#E5F29E]',
    accentText: 'text-[#161242]',
    cta: 'Open Live Now',
    target: 'live',
  },
  {
    id: 'stadium-3d',
    title: '3D Stadium Game',
    eyebrow: 'Interactive Three.js Arena',
    caption: 'Play inside a floodlit 3D bowl with cheering crowd, flying bails, shot timing controls, and DB scoreboards.',
    image: HERO_IMG,
    frameBg: 'bg-[#FDE68A]',
    accentText: 'text-[#161242]',
    cta: 'Play 3D Cricket',
    target: 'game',
  },
  {
    id: 'mega-auction',
    title: 'Player Mega Auction',
    eyebrow: 'Live Multi-Member Room',
    caption: 'Claim a franchise, manage your ₹100 Cr purse, outbid rivals live over WebSockets, and hear the hammer drop.',
    image: TROPHY_IMG,
    frameBg: 'bg-[#DDD6FE]',
    accentText: 'text-[#161242]',
    cta: 'Enter Auction',
    target: 'auction',
  },
  {
    id: 'schedules-rankings',
    title: 'Fixtures & Rankings',
    eyebrow: 'PostgreSQL Player Catalog',
    caption: 'Track upcoming bilateral schedules, sample results, T20/ODI/Test tables, and normalized player statistics.',
    image: FIXTURE_IMG,
    frameBg: 'bg-[#FCE7F3]',
    accentText: 'text-[#161242]',
    cta: 'Browse Tables',
    target: 'rankings',
  },
];

export function LandingView({
  matches,
  t20Rankings,
  onOpenMatch,
  onNavigate,
}: LandingViewProps) {
  const [slideIdx, setSlideIdx] = useState(0);
  const [selectedFixture, setSelectedFixture] = useState<MatchListItem | null>(null);
  const dragStartXRef = useRef<number | null>(null);
  const didDragRef = useRef(false);
  const demoMatch = matches.find((m) => m.id === 'demo') ?? matches[0];
  const demoSnap = demoMatch?.snapshot;
  const demoInn = demoSnap ? demoSnap.innings[demoSnap.currentInnings - 1] : null;
  const upcoming = matches.filter((m) => m.status === 'upcoming').slice(0, 3);
  const completed = matches.filter((m) => m.status === 'completed').slice(0, 2);

  const prevSlide = () => setSlideIdx((i) => (i - 1 + SHOWCASE_SLIDES.length) % SHOWCASE_SLIDES.length);
  const nextSlide = () => setSlideIdx((i) => (i + 1) % SHOWCASE_SLIDES.length);

  const handleCarouselPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStartXRef.current = e.clientX;
    didDragRef.current = false;
  };

  const handleCarouselPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartXRef.current === null) return;
    if (Math.abs(e.clientX - dragStartXRef.current) > 10) {
      didDragRef.current = true;
    }
  };

  const handleCarouselPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartXRef.current === null) return;
    const dx = e.clientX - dragStartXRef.current;
    dragStartXRef.current = null;
    if (Math.abs(dx) > 45) {
      didDragRef.current = true;
      if (dx < 0) nextSlide();
      else prevSlide();
      window.setTimeout(() => {
        didDragRef.current = false;
      }, 80);
    } else if (!didDragRef.current) {
      didDragRef.current = false;
    } else {
      window.setTimeout(() => {
        didDragRef.current = false;
      }, 80);
    }
  };

  return (
    <div className="space-y-14 pb-20 animate-fade-slide">
      {/* Floodlit Mood Indigo Stadium Hero */}
      <section className="relative overflow-hidden rounded-3xl border-2 border-[#F5D565]/35 bg-[#161242] min-h-[430px] flex items-end shadow-[0_24px_60px_-20px_rgba(22,18,66,0.7)]">
        <ImageWithFallback
          src={HERO_IMG}
          alt="Floodlit international cricket stadium at night"
          className="absolute inset-0 w-full h-full object-cover opacity-75"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#161242] via-[#161242]/75 to-[#31277A]/40" />
        <div className="absolute -right-24 -top-24 w-96 h-96 rounded-full mi-mandala-ring opacity-45 pointer-events-none" />

        <div className="relative z-10 w-full p-6 sm:p-10 lg:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
          <div className="lg:col-span-7 space-y-4">
            <p className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold tracking-[0.16em] uppercase text-[#F5D565]">
              <span className="w-2 h-2 rounded-full bg-[#E11D48] animate-pulse" />
              {demoMatch?.isDemo ? 'Simulated Live Feed · Real DB Sync' : 'Live Broadcast Centre'}
            </p>
            <h1 className="font-poster text-[clamp(2.2rem,5vw,4rem)] leading-[1.02] tracking-wide text-[#FFFDF5] [text-wrap:balance]">
              Every Ball. <span className="text-[#F5D565]">Live.</span> Playable.
            </h1>
            <p className="text-sm sm:text-base text-[#E2E8F0] max-w-xl leading-relaxed">
              Experience real-time ball-by-ball scoring, reconnect replay, interactive 3D stadium cricket, live franchise player auctions, and grounded Ask the Match AI in one arena.
            </p>

            {/* Signature Mood Indigo Pill Action Trio */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onOpenMatch(demoMatch?.id ?? 'demo')}
                className="mi-btn-gold h-11 px-6 rounded-full font-display text-lg font-extrabold tracking-wide flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                LIVE NOW <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('game')}
                className="mi-btn-crimson h-11 px-6 rounded-full font-display text-lg font-extrabold tracking-wide flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Gamepad2 className="w-4 h-4" /> 3D CRICKET
              </button>
              <button
                type="button"
                onClick={() => onNavigate('auction')}
                className="h-11 px-5 rounded-full border-2 border-[#F5D565]/60 bg-[#231C5E]/80 hover:bg-[#F5D565]/15 text-[#F5D565] font-display text-lg font-bold tracking-wide flex items-center gap-2 whitespace-nowrap transition-all cursor-pointer"
              >
                <Gavel className="w-4 h-4" /> AUCTION
              </button>
            </div>
          </div>

          {/* Live Scoreboard Preview Poster Card */}
          {demoMatch && (
            <button
              type="button"
              onClick={() => onOpenMatch(demoMatch.id)}
              className="lg:col-span-5 text-left rounded-2xl border-2 border-[#F5D565]/55 bg-[#231C5E]/90 backdrop-blur-md p-5 sm:p-6 hover:border-[#F5D565] hover:-translate-y-1 transition-all cursor-pointer"
            >
              <div className="flex items-center justify-between gap-3 text-[11px] font-mono uppercase tracking-wider">
                <span className="text-[#DCF29B] font-semibold flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#10B981] animate-pulse" />
                  {demoMatch.isDemo ? 'LIVE · SIMULATED' : 'LIVE NOW'}
                </span>
                <span className="text-[#F5D565]">
                  {demoMatch.format} · {demoInn ? `${demoInn.overs} ov` : '0.0 ov'}
                </span>
              </div>

              <div className="mt-4 flex items-end justify-between gap-4">
                <div>
                  <div className="font-poster text-2xl sm:text-3xl text-[#FFFDF5] tracking-wider">
                    {demoInn?.battingTeamShort ?? demoMatch.teamAShort}
                  </div>
                  <div className="text-xs text-[#DDD6FE]/80 mt-0.5">{demoMatch.venue}</div>
                </div>
                <div className="text-right">
                  <div className="font-poster text-3xl sm:text-4xl text-[#F5D565] tabular-nums">
                    {demoInn ? `${demoInn.runs}/${demoInn.wickets}` : '0/0'}
                  </div>
                  <div className="font-mono text-xs text-[#DCF29B] tabular-nums mt-0.5">
                    CRR {demoInn?.runRate.toFixed(2) ?? '0.00'}
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-[#F5D565]/20 flex items-center justify-between text-xs">
                <span className="text-[#FFFDF5]/85 truncate pr-2">
                  {demoInn ? `${demoInn.striker}* · ${demoInn.currentBowler}` : demoMatch.title}
                </span>
                <span className="font-display font-bold text-sm text-[#F5D565] whitespace-nowrap">
                  Watch live →
                </span>
              </div>
            </button>
          )}
        </div>
      </section>

      {/* Mood Indigo-style Pastel Framed 3D Showcase Carousel */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#A31C24] dark:text-[#F5D565]">
              Festival Arena Showcase
            </p>
            <h2 className="font-poster text-2xl sm:text-4xl text-[#19144A] dark:text-[#FFFDF5] tracking-wide mt-1">
              Explore Arenas
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={prevSlide}
              aria-label="Previous showcase slide"
              className="w-10 h-10 rounded-full border-2 border-[#19144A]/20 dark:border-[#F5D565]/40 text-[#19144A] dark:text-[#F5D565] hover:bg-[#F5D565] hover:text-[#161242] flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={nextSlide}
              aria-label="Next showcase slide"
              className="w-10 h-10 rounded-full border-2 border-[#19144A]/20 dark:border-[#F5D565]/40 text-[#19144A] dark:text-[#F5D565] hover:bg-[#F5D565] hover:text-[#161242] flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 3-Card Perspective Carousel Row */}
        <div
          className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center select-none touch-pan-y cursor-grab active:cursor-grabbing"
          onPointerDown={handleCarouselPointerDown}
          onPointerMove={handleCarouselPointerMove}
          onPointerUp={handleCarouselPointerUp}
          onPointerCancel={handleCarouselPointerUp}
          onDragStart={(e) => e.preventDefault()}
        >
          {[-1, 0, 1].map((offset) => {
            const idx = (slideIdx + offset + SHOWCASE_SLIDES.length) % SHOWCASE_SLIDES.length;
            const slide = SHOWCASE_SLIDES[idx];
            const isCenter = offset === 0;
            return (
              <button
                key={`${slide.id}-${offset}`}
                type="button"
                draggable={false}
                onClick={(e) => {
                  if (didDragRef.current) {
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                  }
                  if (isCenter) onNavigate(slide.target);
                  else setSlideIdx(idx);
                }}
                className={`text-left rounded-3xl p-3 sm:p-4 transition-all duration-300 cursor-pointer ${slide.frameBg} ${
                  isCenter
                    ? 'md:col-span-6 scale-100 ring-4 ring-[#F5D565]/65 shadow-[0_24px_50px_-18px_rgba(22,18,66,0.65)] z-10'
                    : 'hidden md:block md:col-span-3 opacity-80 scale-[0.93] hover:opacity-100 hover:scale-[0.96]'
                }`}
              >
                <div className="rounded-2xl overflow-hidden bg-[#161242] aspect-[16/10] relative">
                  <ImageWithFallback
                    src={slide.image}
                    alt={slide.title}
                    className="w-full h-full object-cover hover:scale-105 transition-transform duration-500 pointer-events-none"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#161242]/80 via-transparent to-transparent" />
                  <span className="absolute bottom-3 left-3 font-mono text-[10px] font-bold uppercase tracking-widest text-[#F5D565]">
                    {slide.eyebrow}
                  </span>
                </div>

                <div className={`pt-4 px-1 pb-1 ${slide.accentText}`}>
                  <h3 className={`font-poster tracking-wide ${isCenter ? 'text-xl sm:text-2xl' : 'text-base'}`}>
                    {slide.title}
                  </h3>
                  {isCenter && (
                    <>
                      <p className="text-xs sm:text-sm text-[#161242]/80 mt-1.5 leading-relaxed">
                        {slide.caption}
                      </p>
                      <div className="mt-4 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#161242] text-[#F5D565] font-display font-bold text-sm tracking-wide">
                        {slide.cta} <ArrowRight className="w-3.5 h-3.5" />
                      </div>
                    </>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Signature Mood Indigo Pill Pagination Bar */}
        <div className="flex items-center justify-center">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#19144A]/10 dark:bg-[#231C5E] border border-[#19144A]/15 dark:border-[#F5D565]/25">
            {SHOWCASE_SLIDES.map((s, i) => (
              <button
                key={s.id}
                type="button"
                aria-label={`Show ${s.title}`}
                onClick={() => setSlideIdx(i)}
                className={`h-2.5 rounded-full transition-all cursor-pointer ${
                  i === slideIdx
                    ? 'w-7 bg-[#E11D48] dark:bg-[#F5D565]'
                    : 'w-2.5 bg-[#19144A]/25 dark:bg-[#FFFDF5]/30 hover:bg-[#F5D565]/70'
                }`}
              />
            ))}
          </div>
        </div>
      </section>

      {/* Fixtures & T20 Team Rankings Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-poster text-xl sm:text-2xl text-[#19144A] dark:text-[#FFFDF5] tracking-wide flex items-center gap-2">
              <CalendarDays className="w-5 h-5 text-[#E11D48] dark:text-[#F5D565]" />
              Match Schedule
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('fixtures')}
              className="font-display text-sm font-bold text-[#A31C24] dark:text-[#F5D565] hover:underline cursor-pointer"
            >
              All fixtures →
            </button>
          </div>

          <div className="space-y-3">
            {[...upcoming, ...completed].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => (m.snapshot ? onOpenMatch(m.id) : setSelectedFixture(m))}
                className="w-full text-left mi-card mi-card-hover rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 cursor-pointer"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider">
                    <span
                      className={`font-bold ${
                        m.status === 'upcoming'
                          ? 'text-[#3B82F6] dark:text-[#DCF29B]'
                          : 'text-slate-500 dark:text-[#DDD6FE]/70'
                      }`}
                    >
                      {m.status === 'upcoming' ? 'Upcoming' : 'Result'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-500 dark:text-[#DDD6FE]/70">{m.format}</span>
                    {m.isDemo && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#B45309] dark:text-[#F5D565]">Sample</span>
                      </>
                    )}
                  </div>
                  <div className="font-display text-xl font-extrabold text-[#19144A] dark:text-[#FFFDF5]">
                    {m.title}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-[#DDD6FE]/75 truncate">
                    {m.resultSummary || m.venue}
                  </div>
                </div>
                <span className="px-3.5 py-1.5 rounded-full border border-[#19144A]/15 dark:border-[#F5D565]/35 font-display font-bold text-xs tracking-wide text-[#19144A] dark:text-[#F5D565] whitespace-nowrap">
                  Open →
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-poster text-xl sm:text-2xl text-[#19144A] dark:text-[#FFFDF5] tracking-wide flex items-center gap-2">
              <Trophy className="w-5 h-5 text-[#F5D565]" />
              T20 Rankings
            </h2>
            <span className="font-mono text-[10px] uppercase tracking-wider text-slate-500 dark:text-[#DDD6FE]/70">
              Sample data
            </span>
          </div>

          <div className="mi-card rounded-2xl overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-[#19144A]/5 dark:bg-[#161242]/80 text-[11px] font-mono uppercase tracking-wider text-slate-600 dark:text-[#F5D565]/80">
                <tr>
                  <th className="text-left py-3 px-4">#</th>
                  <th className="text-left py-3 px-2">Team</th>
                  <th className="text-right py-3 px-2">Mat</th>
                  <th className="text-right py-3 px-4">Rating</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#19144A]/10 dark:divide-[#F5D565]/12">
                {t20Rankings.slice(0, 5).map((row) => (
                  <tr
                    key={row.shortCode}
                    className="hover:bg-[#F5D565]/10 dark:hover:bg-[#31277A]/55 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono font-bold text-[#E11D48] dark:text-[#F5D565] tabular-nums">
                      {row.rank}
                    </td>
                    <td className="py-3 px-2 font-bold text-[#19144A] dark:text-[#FFFDF5]">
                      {row.team}
                    </td>
                    <td className="py-3 px-2 text-right font-mono text-xs text-slate-600 dark:text-[#DDD6FE]/80 tabular-nums">
                      {row.matches}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-[#19144A] dark:text-[#DCF29B] tabular-nums">
                      {row.rating}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <FixtureDetailModal
        fixture={selectedFixture}
        onClose={() => setSelectedFixture(null)}
        onOpenMatch={onOpenMatch}
        onPlay3D={() => onNavigate('game')}
      />
    </div>
  );
}
