import { Moon, Sun, X } from 'lucide-react';
import { useDialogA11y } from '../hooks/useDialogA11y';
import type { UserProfile } from '../shared/types';

export type AppViewName = 'home' | 'live' | 'game' | 'auction' | 'fixtures' | 'rankings' | 'admin';

interface MoodIndigoMenuProps {
  open: boolean;
  activeView: AppViewName;
  isDark: boolean;
  user: UserProfile | null;
  onClose: () => void;
  onNavigate: (view: AppViewName) => void;
  onToggleTheme: () => void;
  onOpenAuth: () => void;
}

const MENU_ITEMS: Array<{ id: AppViewName; label: string; subtitle: string }> = [
  { id: 'home', label: 'HOME', subtitle: 'Overview & Slider' },
  { id: 'live', label: 'LIVE NOW', subtitle: 'Match Centre & AI' },
  { id: 'game', label: '3D CRICKET', subtitle: 'Playable Stadium Arena' },
  { id: 'auction', label: 'AUCTION', subtitle: 'Live Franchise Bidding' },
  { id: 'fixtures', label: 'FIXTURES', subtitle: 'Schedules & Results' },
  { id: 'rankings', label: 'RANKINGS', subtitle: 'Teams & Player DB' },
  { id: 'admin', label: 'ADMIN', subtitle: 'Simulator & Controls' },
];

export function MoodIndigoMenu({
  open,
  activeView,
  isDark,
  user,
  onClose,
  onNavigate,
  onToggleTheme,
  onOpenAuth,
}: MoodIndigoMenuProps) {
  const dialogRef = useDialogA11y(open, onClose);
  if (!open) return null;

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Site navigation menu"
      className="fixed inset-0 z-50 bg-[#161242]/98 backdrop-blur-lg flex flex-col justify-between p-6 sm:p-10 animate-fade-slide overflow-y-auto outline-none"
    >
      {/* Top Bar */}
      <div className="max-w-5xl mx-auto w-full flex items-center justify-between">
        <button
          type="button"
          data-dialog-initial-focus
          onClick={onClose}
          aria-label="Close navigation menu"
          className="w-11 h-11 rounded-full border-2 border-[#F5D565]/60 text-[#F5D565] hover:bg-[#F5D565] hover:text-[#161242] flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-6 h-6" />
        </button>

        <div className="font-poster text-xl sm:text-2xl text-[#FFFDF5] tracking-wider">
          KRIKBUZZ <span className="text-[#F5D565]">LIVE</span>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          className="w-11 h-11 rounded-full border-2 border-[#F5D565]/50 text-[#F5D565] hover:bg-[#F5D565]/15 flex items-center justify-center transition-colors cursor-pointer"
        >
          {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
        </button>
      </div>

      {/* Stacked Festival Gold Links */}
      <nav className="max-w-5xl mx-auto w-full my-8 flex flex-col items-center gap-3 sm:gap-4">
        {MENU_ITEMS.map((item) => {
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.id);
                onClose();
              }}
              className="group flex flex-col items-center cursor-pointer"
            >
              <span
                className={`font-poster text-3xl sm:text-5xl tracking-wider transition-all duration-150 flex items-center gap-3 ${
                  active
                    ? 'text-[#FFFDF5] scale-105'
                    : 'text-[#F5D565] hover:text-[#FFFDF5] hover:scale-105'
                }`}
              >
                {active && (
                  <span className="inline-block w-3 h-3 rounded-full bg-[#E11D48] ring-4 ring-[#E11D48]/30" />
                )}
                {item.label}
              </span>
              <span className="text-xs font-medium tracking-widest uppercase text-[#DDD6FE]/70 mt-0.5 group-hover:text-[#F5D565]">
                {item.subtitle}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Bottom Action Bar */}
      <div className="max-w-5xl mx-auto w-full flex flex-wrap items-center justify-between gap-4 border-t border-[#F5D565]/20 pt-5">
        <span className="text-xs text-[#DDD6FE]/80">
          {user ? `Signed in as ${user.name} (${user.role})` : 'Sign in to bid in Auction & predict live overs'}
        </span>
        {!user && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenAuth();
            }}
            className="mi-btn-crimson px-6 py-2.5 rounded-full font-display text-lg font-extrabold tracking-wide cursor-pointer"
          >
            REGISTER / SIGN IN
          </button>
        )}
      </div>
    </div>
  );
}
