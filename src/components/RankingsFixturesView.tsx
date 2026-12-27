import { useState } from 'react';
import type { MatchListItem, RankingPlayerRow, RankingTeamRow } from '../shared/types';

interface RankingsFixturesViewProps {
  mode: 'fixtures' | 'rankings';
  matches: MatchListItem[];
  rankings: {
    sourceLabel: string;
    teams: Record<'T20' | 'ODI' | 'Test', RankingTeamRow[]>;
    batters: RankingPlayerRow[];
    bowlers: RankingPlayerRow[];
  } | null;
  onOpenMatch: (matchId: string) => void;
}

export function RankingsFixturesView({
  mode,
  matches,
  rankings,
  onOpenMatch,
}: RankingsFixturesViewProps) {
  const [formatFilter, setFormatFilter] = useState<'T20' | 'ODI' | 'Test'>('T20');
  const [fixtureFilter, setFixtureFilter] = useState<'all' | 'live' | 'upcoming' | 'completed'>('all');

  if (mode === 'fixtures') {
    const filtered = matches.filter((m) => fixtureFilter === 'all' || m.status === fixtureFilter);
    return (
      <div className="space-y-6 pb-16 animate-fade-slide">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
              Match Schedule & Results
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              The live DEMO match runs continuously. Upcoming and completed fixtures are clearly marked sample entries.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
            {(['all', 'live', 'upcoming', 'completed'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFixtureFilter(tab)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  fixtureFilter === tab
                    ? 'bg-white dark:bg-[#08111F] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-8 text-center text-sm text-slate-500">
            No fixtures match this filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filtered.map((m) => {
              const inn = m.snapshot ? m.snapshot.innings[m.snapshot.currentInnings - 1] : null;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => (m.snapshot ? onOpenMatch(m.id) : undefined)}
                  className={`text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 transition-colors ${
                    m.snapshot
                      ? 'hover:border-[#3B82F6] cursor-pointer'
                      : 'cursor-default opacity-90'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 mb-2">
                    <span>
                      {m.status === 'live'
                        ? 'LIVE · DEMO SIMULATED'
                        : m.status === 'upcoming'
                          ? 'Upcoming · Sample'
                          : 'Completed · Sample'}
                    </span>
                    <span className="font-mono tabular-nums">{m.format}</span>
                  </div>
                  <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                    {m.title}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{m.venue}</p>

                  {inn ? (
                    <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex items-baseline justify-between">
                      <span className="font-display text-3xl font-extrabold text-[#3B82F6] dark:text-[#F4D35E] tabular-nums">
                        {inn.battingTeamShort} {inn.runs}/{inn.wickets}
                      </span>
                      <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                        {inn.overs} ov · Open Centre →
                      </span>
                    </div>
                  ) : (
                    <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <span className="truncate">
                        {m.resultSummary ||
                          `Scheduled: ${new Date(m.scheduledAt).toLocaleString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}`}
                      </span>
                      <span className="font-mono text-[10px] uppercase shrink-0 text-slate-400">
                        {m.status === 'upcoming' ? 'Preview' : 'Archived'}
                      </span>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-16 animate-fade-slide">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
            Rankings
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {rankings?.sourceLabel ?? 'Loading sample rankings...'}
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
          {(['T20', 'ODI', 'Test'] as const).map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => setFormatFilter(fmt)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                formatFilter === fmt
                  ? 'bg-white dark:bg-[#08111F] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {fmt}
            </button>
          ))}
        </div>
      </div>

      {rankings && (
        <>
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                {formatFilter} Team Standings
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <th className="px-5 py-3 text-left font-medium w-14">Rank</th>
                    <th className="px-5 py-3 text-left font-medium">Team</th>
                    <th className="px-5 py-3 text-right font-medium">Matches</th>
                    <th className="px-5 py-3 text-right font-medium">Points</th>
                    <th className="px-5 py-3 text-right font-medium">Rating</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {rankings.teams[formatFilter].map((t) => (
                    <tr key={t.shortCode} className="hover:bg-slate-50 dark:hover:bg-slate-900/40">
                      <td className="px-5 py-3 font-mono tabular-nums text-slate-500">{t.rank}</td>
                      <td className="px-5 py-3 font-semibold text-slate-900 dark:text-white">
                        {t.team} <span className="text-xs font-normal text-slate-400">{t.shortCode}</span>
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {t.matches}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {t.points.toLocaleString()}
                      </td>
                      <td className="px-5 py-3 text-right font-mono font-bold tabular-nums text-[#3B82F6]">
                        {t.rating}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  Leading Batters (Sample)
                </h2>
              </div>
              <table className="w-full text-sm">
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {rankings.batters.map((p) => (
                    <tr key={p.name}>
                      <td className="px-5 py-3 font-mono tabular-nums text-slate-500 w-12">{p.rank}</td>
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900 dark:text-white">{p.name}</p>
                        <p className="text-xs text-slate-500">{p.team} · {p.role}</p>
                      </td>
                      <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-[#3B82F6]">
                        {p.rating}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  Leading Bowlers (Sample)
                </h2>
              </div>
              <table className="w-full text-sm">
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {rankings.bowlers.map((p) => (
                    <tr key={p.name}>
                      <td className="px-5 py-3 font-mono tabular-nums text-slate-500 w-12">{p.rank}</td>
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900 dark:text-white">{p.name}</p>
                        <p className="text-xs text-slate-500">{p.team} · {p.role}</p>
                      </td>
                      <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-[#3B82F6]">
                        {p.rating}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
