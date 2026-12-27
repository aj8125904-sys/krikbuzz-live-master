import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';

interface MoodIndigoSplashProps {
  onDone: () => void;
}

export function MoodIndigoSplash({ onDone }: MoodIndigoSplashProps) {
  const [pct, setPct] = useState(3);

  useEffect(() => {
    const start = performance.now();
    const duration = 1450;
    let raf = 0;

    const step = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(1, elapsed / duration);
      // Ease out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      const val = Math.max(3, Math.round(eased * 100));
      setPct(val);
      if (progress < 1) {
        raf = requestAnimationFrame(step);
      } else {
        setTimeout(onDone, 140);
      }
    };

    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [onDone]);

  return (
    <div
      role="dialog"
      aria-label="Loading Krikbuzz Live"
      className="fixed inset-0 z-50 bg-[#161242] flex flex-col items-center justify-center overflow-hidden"
    >
      {/* Subtle rotating mandala glow */}
      <div className="absolute inset-0 mi-mandala-ring opacity-60 pointer-events-none" />
      <div className="absolute w-72 h-72 rounded-full bg-[#F5D565]/12 blur-3xl pointer-events-none" />

      {/* Brand Splash Title */}
      <div className="relative z-10 mb-6 text-center">
        <p className="font-mono text-[11px] tracking-[0.26em] text-[#F5D565]/80 uppercase">
          Stadium Broadcast Edition
        </p>
        <h1 className="font-poster text-4xl sm:text-5xl text-[#FFFDF5] tracking-wider mt-1">
          KRIKBUZZ <span className="text-[#F5D565]">LIVE</span>
        </h1>
      </div>

      {/* Iconic Mood Indigo-inspired animated pour glass */}
      <div className="relative z-10 w-44 h-60 flex flex-col items-center justify-end">
        {/* Pouring golden stream */}
        <div
          className="absolute top-0 left-1/2 -translate-x-1/2 w-2 rounded-full bg-gradient-to-b from-[#F5D565] via-[#E9B949] to-[#D97706] animate-stream-pour"
          style={{ height: `${Math.max(18, 100 - pct * 0.65)}%` }}
        />

        {/* Glass vessel SVG */}
        <svg
          viewBox="0 0 120 140"
          className="w-36 h-44 drop-shadow-[0_0_24px_rgba(245,213,101,0.28)]"
          aria-hidden="true"
        >
          <defs>
            <clipPath id="mi-glass-clip">
              <path d="M18 16 L102 16 L90 128 L30 128 Z" />
            </clipPath>
            <linearGradient id="mi-chai-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F5D565" />
              <stop offset="55%" stopColor="#D99B38" />
              <stop offset="100%" stopColor="#92400E" />
            </linearGradient>
          </defs>

          {/* Filled energy/chai liquid */}
          <g clipPath="url(#mi-glass-clip)">
            <rect
              x="0"
              y={132 - (pct / 100) * 116}
              width="120"
              height="130"
              fill="url(#mi-chai-grad)"
              className="transition-all duration-100"
            />
            <ellipse
              cx="60"
              cy={132 - (pct / 100) * 116}
              rx="42"
              ry="4.5"
              fill="#FFFDF5"
              opacity="0.45"
            />
          </g>

          {/* Glass outline */}
          <path
            d="M18 16 L102 16 L90 128 L30 128 Z"
            fill="none"
            stroke="#FFFDF5"
            strokeWidth="3"
            strokeLinejoin="round"
            opacity="0.88"
          />
          <line x1="30" y1="28" x2="36" y2="112" stroke="#FFFDF5" strokeWidth="2" opacity="0.28" strokeLinecap="round" />
        </svg>
      </div>

      {/* Numeric Gold Counter */}
      <div className="relative z-10 mt-4 font-poster text-4xl text-[#F5D565] tabular-nums tracking-wider">
        {pct}%
      </div>

      {/* Bottom Right Signature Yellow Skip Pill */}
      <button
        type="button"
        onClick={onDone}
        className="mi-btn-gold fixed bottom-6 right-6 px-6 py-2.5 rounded-full font-display text-lg font-extrabold tracking-wide flex items-center gap-2 cursor-pointer"
      >
        Skip <ArrowRight className="w-4 h-4" />
      </button>
    </div>
  );
}
