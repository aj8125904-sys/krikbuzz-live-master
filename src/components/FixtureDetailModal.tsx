import { CalendarDays, Gamepad2, MapPin, Radio, Trophy, X } from 'lucide-react';
import { useDialogA11y } from '../hooks/useDialogA11y';
import type { MatchListItem } from '../shared/types';

interface FixtureDetailModalProps {
  fixture: MatchListItem | null;
  onClose: () => void;
  onOpenMatch: (matchId: string) => void;
  onPlay3D?: () => void;
}

export function FixtureDetailModal({
  fixture,
  onClose,
  onOpenMatch,
  onPlay3D,
}: FixtureDetailModalProps) {
  const dialogRef = useDialogA11y(Boolean(fixture), onClose);

  if (!fixture) return null;

  const isLive = fixture.status === 'live';
  const isUpcoming = fixture.status === 'upcoming';
  const inn = fixture.snapshot
    ? fixture.snapshot.innings[fixture.snapshot.currentInnings - 1]
    : null;

  const formattedDate = new Date(fixture.scheduledAt).toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="fixture-detail-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border-2 border-[#19144A]/15 dark:border-[#F5D565]/40 bg-white dark:bg-[#19144A] text-[#19144A] dark:text-[#FFFDF5] p-6 shadow-2xl animate-fade-slide outline-none"
      >
        <div className="flex items-start justify-between gap-4 mb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-wider">
              <span
                className={
                  isLive
                    ? 'text-[#10B981]'
                    : isUpcoming
                      ? 'text-[#3B82F6] dark:text-[#DCF29B]'
                      : 'text-amber-600 dark:text-[#F5D565]'
                }
              >
                {isLive
                  ? 'LIVE · DEMO SIMULATED'
                  : isUpcoming
                    ? 'UPCOMING · SAMPLE'
                    : 'COMPLETED · SAMPLE'}
              </span>
              <span className="opacity-50">·</span>
              <span className="text-slate-500 dark:text-[#DDD6FE]">{fixture.format} ({fixture.maxOvers} ov)</span>
            </div>
            <h2
              id="fixture-detail-title"
              className="font-poster text-2xl sm:text-3xl tracking-wide leading-tight"
            >
              {fixture.title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#DDD6FE]/80">{fixture.series}</p>
          </div>
          <button
            type="button"
            data-dialog-initial-focus
            onClick={onClose}
            aria-label="Close fixture details"
            className="min-h-[40px] min-w-[40px] rounded-full border border-slate-200 dark:border-[#F5D565]/35 flex items-center justify-center text-slate-600 dark:text-[#F5D565] hover:bg-slate-100 dark:hover:bg-[#F5D565]/15 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Teams VS banner */}
        <div className="rounded-2xl border border-slate-200 dark:border-[#F5D565]/25 bg-slate-50 dark:bg-[#110D35] p-4 mb-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-9 h-9 rounded-full shrink-0 border-2 border-white/40 flex items-center justify-center font-mono text-xs font-extrabold text-white"
                style={{ backgroundColor: fixture.teamAColor }}
              >
                {fixture.teamAShort}
              </span>
              <span className="font-display text-lg font-extrabold truncate">{fixture.teamA}</span>
            </div>
            <span className="font-mono text-xs font-bold text-[#E11D48] dark:text-[#F5D565] shrink-0">VS</span>
            <div className="flex items-center gap-2.5 min-w-0 justify-end">
              <span className="font-display text-lg font-extrabold truncate text-right">{fixture.teamB}</span>
              <span
                className="w-9 h-9 rounded-full shrink-0 border-2 border-white/40 flex items-center justify-center font-mono text-xs font-extrabold text-white"
                style={{ backgroundColor: fixture.teamBColor }}
              >
                {fixture.teamBShort}
              </span>
            </div>
          </div>

          {inn ? (
            <div className="mt-3 pt-3 border-t border-slate-200 dark:border-[#F5D565]/15 flex items-center justify-between text-xs font-mono">
              <span className="text-[#3B82F6] dark:text-[#F5D565] font-bold text-base tabular-nums">
                {inn.battingTeamShort} {inn.runs}/{inn.wickets} ({inn.overs} ov)
              </span>
              <span className="text-slate-500 dark:text-[#DDD6FE]">CRR {inn.runRate.toFixed(2)}</span>
            </div>
          ) : fixture.resultSummary ? (
            <div className="mt-3 pt-3 border-t border-slate-200 dark:border-[#F5D565]/15 flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-[#DCF29B]">
              <Trophy className="w-4 h-4 shrink-0" />
              <span>{fixture.resultSummary}</span>
            </div>
          ) : (
            <div className="mt-3 pt-3 border-t border-slate-200 dark:border-[#F5D565]/15 text-xs text-slate-600 dark:text-[#DDD6FE]/85">
              Illustrative sample fixture. Live ball-by-ball feed runs on the DEMO Match Centre.
            </div>
          )}
        </div>

        {/* Metadata rows */}
        <dl className="space-y-2.5 text-xs sm:text-sm mb-5">
          <div className="flex items-start gap-2.5">
            <MapPin className="w-4 h-4 text-[#E11D48] dark:text-[#F5D565] mt-0.5 shrink-0" />
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-wider text-slate-500 dark:text-[#DDD6FE]/65">Venue</dt>
              <dd className="font-medium">{fixture.venue}</dd>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <CalendarDays className="w-4 h-4 text-[#3B82F6] dark:text-[#DCF29B] mt-0.5 shrink-0" />
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-wider text-slate-500 dark:text-[#DDD6FE]/65">
                {isUpcoming ? 'Scheduled Start' : 'Match Date'}
              </dt>
              <dd className="font-medium tabular-nums">{formattedDate}</dd>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <Radio className="w-4 h-4 text-amber-500 dark:text-[#F5D565] mt-0.5 shrink-0" />
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-wider text-slate-500 dark:text-[#DDD6FE]/65">Toss / Note</dt>
              <dd className="font-medium">{fixture.tossSummary || 'To be decided at the toss'}</dd>
              {fixture.target !== null && (
                <dd className="font-mono text-xs text-slate-500 dark:text-[#DDD6FE]/80 mt-0.5 tabular-nums">
                  1st Innings Target: {fixture.target}
                </dd>
              )}
            </div>
          </div>
        </dl>

        <div className="flex flex-wrap items-center gap-2.5">
          {fixture.snapshot ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMatch(fixture.id);
              }}
              className="flex-1 h-11 px-4 rounded-xl mi-btn-gold font-display font-extrabold text-base tracking-wide flex items-center justify-center gap-2 cursor-pointer"
            >
              <Radio className="w-4 h-4" />
              Open Live Match Centre
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMatch('demo');
              }}
              className="flex-1 h-11 px-4 rounded-xl bg-[#3B82F6] hover:bg-[#2563EB] text-white font-display font-bold text-sm tracking-wide flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Radio className="w-4 h-4" />
              Watch Live DEMO Feed
            </button>
          )}
          {onPlay3D && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onPlay3D();
              }}
              className="h-11 px-4 rounded-xl border border-slate-300 dark:border-[#F5D565]/40 text-slate-800 dark:text-[#F5D565] hover:bg-slate-100 dark:hover:bg-[#F5D565]/15 font-display font-bold text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Gamepad2 className="w-4 h-4" />
              Play in 3D
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
