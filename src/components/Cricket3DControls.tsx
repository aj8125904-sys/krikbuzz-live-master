import { useRef } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Swords,
} from 'lucide-react';
import {
  formatOvers,
  type CameraAngle,
  type MatchInningsData,
  type MatchState3D,
} from '../lib/cricket3d/types';

/* 360-degree WCC-style Shot Aiming Wheel */
export function ShotDirectionWheel({
  angleDeg,
  onChange,
  disabled,
}: {
  angleDeg: number;
  onChange: (deg: number) => void;
  disabled?: boolean;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  const pickFromEvent = (e: React.PointerEvent<SVGSVGElement>) => {
    if (disabled || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    if (Math.hypot(dx, dy) < 10) return;
    // Top = 0 deg (straight down ground), Right = +90 (Leg/Mid-wicket), Left = -90 (Off/Cover), Bottom = ±180
    const deg = (Math.atan2(dx, -dy) * 180) / Math.PI;
    onChange(Math.round(deg));
  };

  const rad = (angleDeg * Math.PI) / 180;
  const ax = 68 + Math.sin(rad) * 48;
  const ay = 68 - Math.cos(rad) * 48;

  const zoneName =
    Math.abs(angleDeg) <= 28
      ? 'Straight'
      : angleDeg < -28 && angleDeg >= -78
        ? 'Cover / Off'
        : angleDeg < -78 && angleDeg >= -122
          ? 'Point'
          : angleDeg < -122
            ? 'Third Man'
            : angleDeg > 28 && angleDeg <= 78
              ? 'Mid-Wicket'
              : angleDeg > 78 && angleDeg <= 122
                ? 'Square Leg'
                : 'Fine Leg';

  return (
    <div className="flex flex-col items-center gap-1 select-none shrink-0">
      <svg
        ref={svgRef}
        viewBox="0 0 136 136"
        className={`w-28 h-28 sm:w-32 sm:h-32 touch-none ${disabled ? 'opacity-60' : 'cursor-crosshair'}`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          pickFromEvent(e);
        }}
        onPointerMove={(e) => {
          if (e.buttons === 1) pickFromEvent(e);
        }}
        aria-label="Shot Direction Wheel"
      >
        <circle cx="68" cy="68" r="62" fill="#134e26" stroke="#F5D565" strokeWidth="2.5" />
        <circle
          cx="68"
          cy="68"
          r="32"
          fill="none"
          stroke="rgba(255,255,255,0.4)"
          strokeDasharray="4 4"
          strokeWidth="1.2"
        />
        {/* Pitch strip */}
        <rect x="63" y="54" width="10" height="28" fill="#d5ba86" rx="2" />
        {/* Aim arrow */}
        <line x1="68" y1="68" x2={ax} y2={ay} stroke="#F5D565" strokeWidth="4" strokeLinecap="round" />
        <circle cx={ax} cy={ay} r="6.5" fill="#F5D565" stroke="#110D35" strokeWidth="2" />
        {/* Zone hint labels */}
        <text x="68" y="16" textAnchor="middle" fill="#DCF29B" fontSize="8" fontWeight="bold">STR</text>
        <text x="16" y="71" textAnchor="middle" fill="#FFFDF5" fontSize="8" fontWeight="bold">OFF</text>
        <text x="120" y="71" textAnchor="middle" fill="#FFFDF5" fontSize="8" fontWeight="bold">LEG</text>
        <text x="68" y="125" textAnchor="middle" fill="#DDD6FE" fontSize="7" fontWeight="bold">FINE</text>
      </svg>
      <div className="font-mono text-[10px] text-[#F5D565] font-bold">
        {zoneName} ({angleDeg}°)
      </div>
    </div>
  );
}

/* Action Replay Timeline Bar */
export function ReplayControlBar({
  progress,
  duration,
  playing,
  speed,
  cameraAngle,
  onTogglePlay,
  onScrub,
  onChangeSpeed,
  onChangeCamera,
  onRestart,
  onExit,
}: {
  progress: number;
  duration: number;
  playing: boolean;
  speed: number;
  cameraAngle: CameraAngle;
  onTogglePlay: () => void;
  onScrub: (nextSec: number) => void;
  onChangeSpeed: (s: number) => void;
  onChangeCamera: (c: CameraAngle) => void;
  onRestart: () => void;
  onExit: () => void;
}) {
  const pct = duration > 0 ? Math.min(100, (progress / duration) * 100) : 0;
  return (
    <div className="rounded-xl bg-[#110D35] border-2 border-[#F5D565] px-3 py-2.5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-poster text-sm text-[#F5D565] tracking-wider">ACTION REPLAY</span>
          <span className="font-mono text-[10px] text-[#DCF29B] tabular-nums">
            {progress.toFixed(2)}s / {duration.toFixed(2)}s
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {([0.25, 0.5, 1] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onChangeSpeed(s)}
              className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold cursor-pointer ${
                speed === s ? 'bg-[#F5D565] text-[#110D35]' : 'bg-[#1B1554] text-[#DDD6FE]'
              }`}
            >
              {s}x
            </button>
          ))}
          <button
            type="button"
            onClick={onExit}
            className="ml-1 px-2.5 py-0.5 rounded bg-[#E11D48] text-white text-[10px] font-bold cursor-pointer"
          >
            Exit Replay
          </button>
        </div>
      </div>

      {/* Scrubber bar */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onRestart}
          aria-label="Restart Replay"
          className="p-1.5 rounded-lg bg-[#1B1554] text-[#F5D565] hover:bg-[#2A226E] cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onScrub(Math.max(0, progress - 0.2))}
          aria-label="Step Back"
          className="p-1.5 rounded-lg bg-[#1B1554] text-[#DDD6FE] hover:bg-[#2A226E] cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={playing ? 'Pause Replay' : 'Play Replay'}
          className="p-1.5 rounded-lg bg-[#F5D565] text-[#110D35] cursor-pointer"
        >
          {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => onScrub(Math.min(duration, progress + 0.2))}
          aria-label="Step Forward"
          className="p-1.5 rounded-lg bg-[#1B1554] text-[#DDD6FE] hover:bg-[#2A226E] cursor-pointer"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>

        <input
          type="range"
          min={0}
          max={Math.max(0.1, duration)}
          step={0.02}
          value={progress}
          onChange={(e) => onScrub(Number(e.target.value))}
          aria-label="Replay Timeline"
          className="flex-1 accent-[#F5D565] cursor-pointer"
          style={{
            background: `linear-gradient(to right, #F5D565 ${pct}%, #312A75 ${pct}%)`,
          }}
        />
      </div>

      {/* Camera angle chooser inside replay */}
      <div className="flex flex-wrap items-center gap-1">
        <span className="font-mono text-[10px] text-[#DDD6FE]/75 mr-1 flex items-center gap-1">
          <Camera className="w-3 h-3" /> Angle:
        </span>
        {(['auto', 'broadcast', 'bowler', 'batter', 'side', 'ballcam', 'aerial'] as CameraAngle[]).map((cam) => (
          <button
            key={cam}
            type="button"
            onClick={() => onChangeCamera(cam)}
            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase cursor-pointer ${
              cameraAngle === cam
                ? 'bg-[#DCF29B] text-[#110D35]'
                : 'bg-[#19144A] text-[#DDD6FE] border border-[#312A75]'
            }`}
          >
            {cam === 'auto' ? 'Auto-Cut' : cam}
          </button>
        ))}
      </div>
    </div>
  );
}

/* Full 2-Innings Scorecard Table */
export function MatchScorecardPanel({
  matchState,
}: {
  matchState: MatchState3D;
}) {
  const renderCard = (inn: MatchInningsData) => (
    <div key={inn.inningsNumber} className="space-y-3">
      <div className="flex items-center justify-between border-b border-[#312A75] pb-1.5">
        <div className="font-poster text-lg text-[#F5D565] tracking-wide flex items-center gap-1.5">
          <Swords className="w-4 h-4" />
          {inn.inningsNumber === 1 ? '1st' : '2nd'} Innings · {inn.battingTeam.name}
        </div>
        <div className="font-mono text-sm font-bold text-[#FFFDF5] tabular-nums">
          {inn.runs}/{inn.wickets} ({formatOvers(inn.legalBalls)}/{matchState.oversLimit})
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="overflow-x-auto rounded-xl bg-[#110D35] border border-[#312A75]">
          <table className="w-full text-left">
            <thead className="text-[10px] font-mono uppercase text-[#DDD6FE]/70 bg-[#19144A]">
              <tr>
                <th className="py-2 px-2.5">Batter</th>
                <th className="py-2 px-1.5 text-right">R</th>
                <th className="py-2 px-1.5 text-right">B</th>
                <th className="py-2 px-1.5 text-right">4s</th>
                <th className="py-2 px-1.5 text-right">6s</th>
                <th className="py-2 px-2 text-right">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2B2468]">
              {inn.batterCard.map((b, i) => {
                const isCrease = i === inn.strikerIdx || i === inn.nonStrikerIdx;
                const sr = b.balls > 0 ? Math.round((b.runs / b.balls) * 100) : 0;
                return (
                  <tr key={`${b.name}-${i}`} className={b.out ? 'opacity-65' : ''}>
                    <td className="py-1.5 px-2.5">
                      <div className="font-semibold text-[#FFFDF5]">
                        {b.name}
                        {i === inn.strikerIdx && !b.out && matchState.stage === 'playing' && matchState.currentInnings === inn.inningsNumber ? '*' : ''}
                        {!isCrease && !b.out && b.balls === 0 ? '' : ''}
                      </div>
                      <div className="text-[10px] text-[#DDD6FE]/65">
                        {b.out ? b.dismissal : isCrease ? 'batting' : 'yet to bat'}
                      </div>
                    </td>
                    <td className="py-1.5 px-1.5 text-right font-mono font-bold text-[#F5D565] tabular-nums">{b.runs}</td>
                    <td className="py-1.5 px-1.5 text-right font-mono tabular-nums text-[#DDD6FE]">{b.balls}</td>
                    <td className="py-1.5 px-1.5 text-right font-mono tabular-nums text-[#DDD6FE]">{b.fours}</td>
                    <td className="py-1.5 px-1.5 text-right font-mono tabular-nums text-[#DDD6FE]">{b.sixes}</td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums text-[#DCF29B]">{sr}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="overflow-x-auto rounded-xl bg-[#110D35] border border-[#312A75]">
          <table className="w-full text-left">
            <thead className="text-[10px] font-mono uppercase text-[#DDD6FE]/70 bg-[#19144A]">
              <tr>
                <th className="py-2 px-2.5">
                  <span className="inline-flex items-center gap-1"><Shield className="w-3 h-3" /> Bowler</span>
                </th>
                <th className="py-2 px-1.5 text-right">O</th>
                <th className="py-2 px-1.5 text-right">R</th>
                <th className="py-2 px-1.5 text-right">W</th>
                <th className="py-2 px-2 text-right">Econ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2B2468]">
              {inn.bowlerCard.map((bw, i) => {
                const oversDec = bw.legalBalls / 6;
                const econ = oversDec > 0 ? (bw.runs / oversDec).toFixed(1) : '0.0';
                return (
                  <tr key={`${bw.name}-${i}`}>
                    <td className="py-1.5 px-2.5 font-semibold text-[#FFFDF5]">
                      {bw.name}
                      {i === inn.bowlerIdx && matchState.stage === 'playing' && matchState.currentInnings === inn.inningsNumber ? ' •' : ''}
                    </td>
                    <td className="py-1.5 px-1.5 text-right font-mono tabular-nums text-[#DDD6FE]">{formatOvers(bw.legalBalls)}</td>
                    <td className="py-1.5 px-1.5 text-right font-mono tabular-nums text-[#DDD6FE]">{bw.runs}</td>
                    <td className="py-1.5 px-1.5 text-right font-mono font-bold text-[#E11D48] tabular-nums">{bw.wickets}</td>
                    <td className="py-1.5 px-2 text-right font-mono tabular-nums text-[#DCF29B]">{econ}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  return (
    <div className="rounded-2xl bg-[#161242] border border-[#312A75] p-4 space-y-5">
      {renderCard(matchState.innings1)}
      {matchState.innings2 && renderCard(matchState.innings2)}
    </div>
  );
}
