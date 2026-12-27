import { useState } from 'react';
import { Check, Copy, Share2, X } from 'lucide-react';
import { useDialogA11y } from '../hooks/useDialogA11y';
import type { MatchSnapshotState } from '../shared/types';

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
  snapshot: MatchSnapshotState | null;
}

export function ShareModal({ open, onClose, snapshot }: ShareModalProps) {
  const [copied, setCopied] = useState(false);
  const dialogRef = useDialogA11y(open && Boolean(snapshot), onClose);

  if (!open || !snapshot) return null;

  const inn = snapshot.innings[snapshot.currentInnings - 1];
  const scoreLine = inn
    ? `${inn.battingTeamShort} ${inn.runs}/${inn.wickets} (${inn.overs} ov, CRR ${inn.runRate})`
    : snapshot.shortTitle;
  const tag = snapshot.isDemo ? '[DEMO · Simulated]' : '[LIVE]';
  const shareUrl = window.location.href;
  const shareText = `${tag} ${snapshot.shortTitle} — ${scoreLine}${
    snapshot.target ? ` | Target ${snapshot.target}` : ''
  }. Follow ball-by-ball on Krikbuzz Live: ${shareUrl}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Krikbuzz Live · ${snapshot.shortTitle}`,
          text: shareText,
          url: shareUrl,
        });
      } catch {
        // user cancelled share
      }
    } else {
      await handleCopy();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 shadow-2xl animate-fade-slide outline-none"
      >
        <div className="flex items-start justify-between gap-4 mb-4">
          <h2
            id="share-modal-title"
            className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
          >
            Share Live Score
          </h2>
          <button
            type="button"
            data-dialog-initial-focus
            onClick={onClose}
            aria-label="Close share dialog"
            className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#08111F] p-4 mb-4">
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-1">
            {snapshot.isDemo ? 'DEMO · Simulated' : 'Live Broadcast'} · {snapshot.series}
          </p>
          <p className="font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {scoreLine}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{snapshot.venue}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-3">
          <button
            type="button"
            onClick={handleCopy}
            className="h-11 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copied Score' : 'Copy Update'}
          </button>
          <button
            type="button"
            onClick={handleNativeShare}
            className="h-11 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#08111F] hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            Share Device Sheet
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs">
          <a
            href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 text-center py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors"
          >
            Share to WhatsApp
          </a>
          <a
            href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 text-center py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors"
          >
            Post on X
          </a>
        </div>
      </div>
    </div>
  );
}
