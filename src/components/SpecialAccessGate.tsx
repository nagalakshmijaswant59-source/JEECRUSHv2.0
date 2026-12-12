import React, {useState} from 'react';
import {KeyRound, Lock, ShieldCheck, Unlock} from 'lucide-react';
import {attemptSpecialAccessUnlock} from '../lib/specialAccess';

interface SpecialAccessGateProps {
  title: string;
  description: string;
  compact?: boolean;
  onUnlocked: () => void;
  onGoToSettings?: () => void;
}

export const SpecialAccessGate: React.FC<SpecialAccessGateProps> = ({
  title,
  description,
  compact = false,
  onUnlocked,
  onGoToSettings,
}) => {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = attemptSpecialAccessUnlock(code);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setError(null);
    setCode('');
    onUnlocked();
  };

  return (
    <div
      data-testid="special-access-gate"
      className={`rounded-2xl border border-amber-300/80 dark:border-amber-500/30 bg-gradient-to-br from-amber-50/90 via-white to-blue-50/40 dark:from-[#161C2C] dark:via-[#121826] dark:to-[#1B1914] ${
        compact ? 'p-4' : 'p-5 sm:p-6'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-300/60 dark:border-amber-500/30 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              Special Access Locked
            </div>
            <h3 className="font-display font-bold text-base text-slate-900 dark:text-white mt-0.5">
              {title}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
              {description}
            </p>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <div className="relative flex-1">
          <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="password"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              if (error) setError(null);
            }}
            placeholder="Enter Special Access code..."
            aria-label="Special Access code"
            className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
          />
        </div>
        <button
          type="submit"
          className="min-h-[40px] px-4 rounded-xl bg-[#0F4C81] hover:bg-[#1D4ED8] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Unlock className="w-4 h-4" />
          Unlock Access
        </button>
        {onGoToSettings && (
          <button
            type="button"
            onClick={onGoToSettings}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D2E] hover:border-blue-500 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
          >
            Login &amp; Settings
          </button>
        )}
      </form>

      {error && (
        <p role="alert" className="mt-2 text-xs font-semibold text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}
    </div>
  );
};
