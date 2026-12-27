import { useMemo, useState } from 'react';
import { buildOverSummaries } from '../lib/cricketEngine';
import type { BallRecord, MatchSnapshotState } from '../shared/types';

interface MatchGraphsProps {
  balls: BallRecord[];
  snapshot: MatchSnapshotState;
}

export function MatchGraphs({ balls, snapshot }: MatchGraphsProps) {
  const [hoveredOver, setHoveredOver] = useState<{
    inningsNumber: number;
    overNumber: number;
    runs: number;
    wickets: number;
    cumulativeRuns: number;
    balls: string[];
  } | null>(null);

  const summaries = useMemo(() => buildOverSummaries(balls), [balls]);
  const inn1 = summaries.filter((s) => s.inningsNumber === 1);
  const inn2 = summaries.filter((s) => s.inningsNumber === 2);

  const maxOverRuns = useMemo(() => {
    const m = Math.max(12, ...summaries.map((s) => s.runs));
    return Math.ceil(m / 4) * 4;
  }, [summaries]);

  const maxCumRuns = useMemo(() => {
    const m = Math.max(30, ...summaries.map((s) => s.cumulativeRuns));
    return Math.ceil(m / 20) * 20;
  }, [summaries]);

  const activeInnings = snapshot.innings[snapshot.currentInnings - 1];
  const partnerships = activeInnings?.partnerships ?? [];
  const maxPartnerRuns = Math.max(20, ...partnerships.map((p) => p.runs));

  const maxOverIdx = useMemo(
    () => Math.max(0, ...summaries.map((s) => s.overNumber + 1)),
    [summaries],
  );
  const chartOvers = Math.max(6, maxOverIdx);
  const wormW = 680;
  const wormH = 220;
  const padL = 40;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const innerW = wormW - padL - padR;
  const innerH = wormH - padT - padB;

  const toWormPoint = (overIdx: number, runs: number) => {
    const x = padL + (overIdx / chartOvers) * innerW;
    const y = padT + innerH - (runs / maxCumRuns) * innerH;
    return { x, y };
  };

  const makePath = (list: typeof inn1) => {
    if (list.length === 0) return '';
    const start = toWormPoint(0, 0);
    const pts = list.map((s) => toWormPoint(s.overNumber + 1, s.cumulativeRuns));
    return [`M ${start.x.toFixed(1)} ${start.y.toFixed(1)}`, ...pts.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)].join(' ');
  };

  const barChartW = 680;
  const barChartH = 220;
  const barInnerW = barChartW - padL - padR;
  const barInnerH = barChartH - padT - padB;
  const barSlots = Math.max(8, maxOverIdx);
  const slotW = barInnerW / barSlots;

  if (balls.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-8 text-center">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Match graphs will populate as soon as the first delivery is bowled.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-slide">
      {/* Manhattan Over-by-Over Bar Chart */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <div>
            <h3 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              Manhattan Runs per Over
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {snapshot.teamAShort} (blue) · {snapshot.teamBShort} (gold) · Red dot indicates wicket in over
            </p>
          </div>
          {hoveredOver && (
            <div className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-200">
              Over {hoveredOver.overNumber + 1} (Inn {hoveredOver.inningsNumber}): {hoveredOver.runs} runs
              {hoveredOver.wickets > 0 ? ` · ${hoveredOver.wickets}W` : ''} · [{hoveredOver.balls.join(' ')}]
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <svg
            viewBox={`0 0 ${barChartW} ${barChartH}`}
            className="w-full min-w-[500px] h-auto"
            role="img"
            aria-label="Manhattan runs per over chart"
          >
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const y = padT + barInnerH * (1 - t);
              const val = Math.round(maxOverRuns * t);
              return (
                <g key={t}>
                  <line
                    x1={padL}
                    x2={barChartW - padR}
                    y1={y}
                    y2={y}
                    className="stroke-slate-200 dark:stroke-slate-800"
                    strokeDasharray={t === 0 ? undefined : '3 3'}
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono tabular-nums"
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {Array.from({ length: barSlots }).map((_, idx) => {
              const s1 = inn1.find((s) => s.overNumber === idx);
              const s2 = inn2.find((s) => s.overNumber === idx);
              const baseX = padL + idx * slotW;
              const barW = s2 ? Math.max(8, slotW * 0.34) : Math.max(10, slotW * 0.56);

              return (
                <g key={idx}>
                  {s1 && (
                    <g
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredOver(s1)}
                      onMouseLeave={() => setHoveredOver(null)}
                    >
                      <rect
                        x={baseX + (s2 ? slotW * 0.14 : (slotW - barW) / 2)}
                        y={padT + barInnerH - (s1.runs / maxOverRuns) * barInnerH}
                        width={barW}
                        height={Math.max(2, (s1.runs / maxOverRuns) * barInnerH)}
                        rx={3}
                        className="fill-[#3B82F6] hover:fill-[#60A5FA] transition-colors"
                      />
                      {s1.wickets > 0 && (
                        <circle
                          cx={baseX + (s2 ? slotW * 0.14 : (slotW - barW) / 2) + barW / 2}
                          cy={padT + barInnerH - (s1.runs / maxOverRuns) * barInnerH - 7}
                          r={4}
                          className="fill-[#EF4444]"
                        />
                      )}
                    </g>
                  )}

                  {s2 && (
                    <g
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredOver(s2)}
                      onMouseLeave={() => setHoveredOver(null)}
                    >
                      <rect
                        x={baseX + slotW * 0.52}
                        y={padT + barInnerH - (s2.runs / maxOverRuns) * barInnerH}
                        width={barW}
                        height={Math.max(2, (s2.runs / maxOverRuns) * barInnerH)}
                        rx={3}
                        className="fill-[#F4D35E] hover:fill-[#FDE68A] transition-colors"
                      />
                      {s2.wickets > 0 && (
                        <circle
                          cx={baseX + slotW * 0.52 + barW / 2}
                          cy={padT + barInnerH - (s2.runs / maxOverRuns) * barInnerH - 7}
                          r={4}
                          className="fill-[#EF4444]"
                        />
                      )}
                    </g>
                  )}

                  <text
                    x={baseX + slotW / 2}
                    y={barChartH - 10}
                    textAnchor="middle"
                    className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono tabular-nums"
                  >
                    {idx + 1}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </section>

      {/* Cumulative Run Worm */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <h3 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Cumulative Run Worm
          </h3>
          <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="inline-block w-3 h-0.5 bg-[#3B82F6]" />
              {snapshot.teamAShort}
            </span>
            {inn2.length > 0 && (
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-3 h-0.5 bg-[#F4D35E]" />
                {snapshot.teamBShort}
              </span>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <svg
            viewBox={`0 0 ${wormW} ${wormH}`}
            className="w-full min-w-[500px] h-auto"
            role="img"
            aria-label="Cumulative run worm chart"
          >
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const y = padT + innerH * (1 - t);
              const val = Math.round(maxCumRuns * t);
              return (
                <g key={t}>
                  <line
                    x1={padL}
                    x2={wormW - padR}
                    y1={y}
                    y2={y}
                    className="stroke-slate-200 dark:stroke-slate-800"
                    strokeDasharray={t === 0 ? undefined : '3 3'}
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono tabular-nums"
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {inn1.length > 0 && (
              <path
                d={makePath(inn1)}
                fill="none"
                stroke="#3B82F6"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {inn1.map((s) => {
              const pt = toWormPoint(s.overNumber + 1, s.cumulativeRuns);
              return (
                <circle
                  key={`w1-${s.overNumber}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={s.wickets > 0 ? 4.5 : 2.5}
                  className={s.wickets > 0 ? 'fill-[#EF4444]' : 'fill-[#3B82F6]'}
                />
              );
            })}

            {inn2.length > 0 && (
              <path
                d={makePath(inn2)}
                fill="none"
                stroke="#F4D35E"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {inn2.map((s) => {
              const pt = toWormPoint(s.overNumber + 1, s.cumulativeRuns);
              return (
                <circle
                  key={`w2-${s.overNumber}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={s.wickets > 0 ? 4.5 : 2.5}
                  className={s.wickets > 0 ? 'fill-[#EF4444]' : 'fill-[#F4D35E]'}
                />
              );
            })}

            {Array.from({ length: chartOvers + 1 }).map((_, idx) => {
              if (chartOvers > 12 && idx % 2 !== 0 && idx !== chartOvers) return null;
              const x = padL + (idx / chartOvers) * innerW;
              return (
                <text
                  key={idx}
                  x={x}
                  y={wormH - 10}
                  textAnchor="middle"
                  className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono tabular-nums"
                >
                  {idx}
                </text>
              );
            })}
          </svg>
        </div>
      </section>

      {/* Partnership Breakdown */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5">
        <h3 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white mb-4">
          Partnerships ({activeInnings?.battingTeamShort})
        </h3>
        <div className="space-y-3">
          {partnerships.map((p, idx) => {
            const pct = Math.max(4, Math.min(100, (p.runs / maxPartnerRuns) * 100));
            return (
              <div key={`${p.pair}-${idx}`} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                    {p.pair}
                    {p.isCurrent ? ' (active)' : ''}
                  </span>
                  <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap shrink-0">
                    {p.runs} ({p.balls}b)
                  </span>
                </div>
                <div className="h-2 w-full rounded bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded transition-all duration-300 ${
                      p.isCurrent ? 'bg-[#3B82F6]' : 'bg-slate-400 dark:bg-slate-600'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
