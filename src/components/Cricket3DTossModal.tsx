import { useEffect, useState } from 'react';
import { Coins, Shield, Swords, Trophy } from 'lucide-react';
import type { TeamSide, UserRole } from '../lib/cricket3d/types';

interface Cricket3DTossModalProps {
  myTeam: TeamSide;
  oppTeam: TeamSide;
  oversLimit: number;
  pitchLabel: string;
  onComplete: (result: {
    call: 'heads' | 'tails';
    resultSide: 'heads' | 'tails';
    winner: 'user' | 'opponent';
    chosenRole: UserRole;
    summary: string;
  }) => void;
  onCancel: () => void;
}

export function Cricket3DTossModal({
  myTeam,
  oppTeam,
  oversLimit,
  pitchLabel,
  onComplete,
  onCancel,
}: Cricket3DTossModalProps) {
  const [step, setStep] = useState<'pick' | 'flipping' | 'result'>('pick');
  const [call, setCall] = useState<'heads' | 'tails'>('heads');
  const [resultSide, setResultSide] = useState<'heads' | 'tails'>('heads');
  const [winner, setWinner] = useState<'user' | 'opponent'>('user');
  const [oppChoice, setOppChoice] = useState<UserRole>('bat');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && step !== 'flipping') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, onCancel]);

  const handleFlip = (picked: 'heads' | 'tails') => {
    setCall(picked);
    setStep('flipping');
    const landed: 'heads' | 'tails' = Math.random() < 0.5 ? 'heads' : 'tails';
    const userWon = landed === picked;
    const aiRole: UserRole = Math.random() < 0.5 ? 'bat' : 'bowl';
    window.setTimeout(() => {
      setResultSide(landed);
      setWinner(userWon ? 'user' : 'opponent');
      setOppChoice(aiRole);
      setStep('result');
    }, 1150);
  };

  const confirmRole = (role: UserRole) => {
    const summary =
      winner === 'user'
        ? `${myTeam.short} won the toss (${resultSide.toUpperCase()}) & elected to ${role === 'bat' ? 'BAT' : 'BOWL'} first.`
        : `${oppTeam.short} won the toss (${resultSide.toUpperCase()}) & elected to ${role === 'bat' ? 'BOWL' : 'BAT'} first.`;
    onComplete({
      call,
      resultSide,
      winner,
      chosenRole: role,
      summary,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Coin Toss"
      className="fixed inset-0 z-50 bg-[#080620]/85 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-3xl bg-[#161242] border-2 border-[#F5D565]/60 p-6 text-center space-y-5 shadow-[0_24px_70px_-15px_rgba(0,0,0,0.85)]">
        <div className="space-y-1">
          <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#F5D565]">
            {oversLimit} Over Match · {pitchLabel}
          </div>
          <h2 className="font-poster text-2xl sm:text-3xl text-[#FFFDF5] tracking-wide">
            {myTeam.short} vs {oppTeam.short} — The Toss
          </h2>
        </div>

        {/* Spinning Gold Toss Coin */}
        <div className="flex justify-center py-2">
          <div
            className={`w-28 h-28 rounded-full border-4 border-[#FFFDF5] bg-gradient-to-br from-[#FDE68A] via-[#F5D565] to-[#B45309] flex flex-col items-center justify-center shadow-[0_12px_32px_rgba(245,213,101,0.45)] transition-transform duration-700 ${
              step === 'flipping' ? 'animate-spin' : ''
            }`}
          >
            <Coins className="w-7 h-7 text-[#161242]" />
            <span className="font-poster text-xl text-[#161242] tracking-wider mt-0.5">
              {step === 'flipping' ? '...' : step === 'result' ? resultSide.toUpperCase() : 'H / T'}
            </span>
          </div>
        </div>

        {step === 'pick' && (
          <div className="space-y-4">
            <p className="text-sm text-[#DDD6FE]">
              Captain of <span className="font-bold text-[#F5D565]">{myTeam.name}</span>, call the coin in the air!
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleFlip('heads')}
                className="h-12 rounded-xl mi-btn-gold font-poster text-lg tracking-wider cursor-pointer"
              >
                HEADS
              </button>
              <button
                type="button"
                onClick={() => handleFlip('tails')}
                className="h-12 rounded-xl mi-btn-crimson font-poster text-lg tracking-wider cursor-pointer"
              >
                TAILS
              </button>
            </div>
            <button
              type="button"
              onClick={onCancel}
              className="text-xs font-semibold text-[#DDD6FE]/75 hover:text-white cursor-pointer"
            >
              Back to setup
            </button>
          </div>
        )}

        {step === 'flipping' && (
          <p className="font-mono text-sm text-[#DCF29B] uppercase tracking-widest">
            Called {call.toUpperCase()} · Coin in the air...
          </p>
        )}

        {step === 'result' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[#110D35] border border-[#312A75] p-3.5 space-y-1">
              <div className="flex items-center justify-center gap-1.5 font-mono text-xs text-[#DCF29B]">
                <Trophy className="w-4 h-4 text-[#F5D565]" />
                <span>It&apos;s {resultSide.toUpperCase()}!</span>
              </div>
              <p className="font-bold text-base text-[#FFFDF5]">
                {winner === 'user'
                  ? `${myTeam.name} won the toss!`
                  : `${oppTeam.name} won the toss and chose to ${oppChoice === 'bat' ? 'BOWL' : 'BAT'} first.`}
              </p>
            </div>

            {winner === 'user' ? (
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => confirmRole('bat')}
                  className="h-12 rounded-xl mi-btn-gold font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Swords className="w-4 h-4" />
                  Bat First
                </button>
                <button
                  type="button"
                  onClick={() => confirmRole('bowl')}
                  className="h-12 rounded-xl mi-btn-crimson font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Shield className="w-4 h-4" />
                  Bowl First
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => confirmRole(oppChoice)}
                className="w-full h-12 rounded-xl mi-btn-gold font-poster text-lg tracking-wider cursor-pointer"
              >
                {oppChoice === 'bat' ? 'Start Batting' : 'Start Bowling'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
