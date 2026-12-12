import React, {useEffect, useRef, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  BookOpen,
  Check,
  Clock,
  Cloud,
  CloudDownload,
  Copy,
  Download,
  Globe,
  KeyRound,
  Keyboard,
  Lock,
  LogIn,
  LogOut,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Unlock,
  Upload,
  Volume2,
} from 'lucide-react';
import {downloadAllChaptersForOffline, getOfflineCachedCount} from '../lib/dataLoader';
import {exportProgressJson, parseBackupFile} from '../lib/progressStore';
import {attemptSpecialAccessUnlock} from '../lib/specialAccess';
import type {
  AIHistoryEntry,
  AIServiceSettings,
  FontScale,
  ModernPreferences,
  PYQIndex,
  ProgressState,
  ThemeMode,
} from '../types';
import {CreatorCard} from './CreatorCard';
import {PWAInstallButton} from './PWAControls';

interface SettingsViewProps {
  index: PYQIndex;
  progress: ProgressState;
  theme: ThemeMode;
  fontScale: FontScale;
  user: User | null;
  authLoading: boolean;
  cloudSynced: boolean;
  aiSettings: AIServiceSettings;
  modernPrefs: ModernPreferences;
  aiHistory: AIHistoryEntry[];
  specialAccessUnlocked: boolean;
  onUnlockSpecialAccess: () => void;
  onLockSpecialAccess: () => void;
  onSignInGoogle: () => void;
  onSignOut: () => void;
  onUpdateAISettings: (next: AIServiceSettings) => void;
  onUpdateModernPrefs: (next: ModernPreferences) => void;
  onChangeTheme: (t: ThemeMode) => void;
  onChangeFontScale: (s: FontScale) => void;
  onRestoreProgress: (next: ProgressState) => void;
  onResetProgress: () => void;
  onToast: (msg: string, tone?: 'ok' | 'bad' | 'neutral') => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  index,
  progress,
  theme,
  fontScale,
  user,
  authLoading,
  cloudSynced,
  aiSettings,
  modernPrefs,
  aiHistory,
  specialAccessUnlocked,
  onUnlockSpecialAccess,
  onLockSpecialAccess,
  onSignInGoogle,
  onSignOut,
  onUpdateAISettings,
  onUpdateModernPrefs,
  onChangeTheme,
  onChangeFontScale,
  onRestoreProgress,
  onResetProgress,
  onToast,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const totalChapters = index.subjects.reduce((sum, s) => sum + s.chs.length, 0);

  const [cachedChapters, setCachedChapters] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [dlProgress, setDlProgress] = useState({done: 0, total: totalChapters});
  const [confirmReset, setConfirmReset] = useState(false);
  const [pendingImport, setPendingImport] = useState<{
    state: ProgressState;
    attemptCount: number;
    bookmarkCount: number;
  } | null>(null);

  // Special Access Code state (NO plaintext code hint!)
  const [accessCodeInput, setAccessCodeInput] = useState('');
  const [accessError, setAccessError] = useState<string | null>(null);

  useEffect(() => {
    void getOfflineCachedCount(index).then(setCachedChapters);
  }, [index]);

  const handleSubmitAccessCode = (e: React.FormEvent) => {
    e.preventDefault();
    const result = attemptSpecialAccessUnlock(accessCodeInput);
    if (!result.ok) {
      setAccessError(result.message);
      onToast('Invalid Special Access code', 'bad');
      return;
    }
    setAccessError(null);
    setAccessCodeInput('');
    onUnlockSpecialAccess();
  };

  const handleDownloadOffline = async () => {
    if (downloading) return;
    setDownloading(true);
    setDlProgress({done: 0, total: totalChapters});
    try {
      await downloadAllChaptersForOffline(index, (done, total) => {
        setDlProgress({done, total});
      });
      const count = await getOfflineCachedCount(index);
      setCachedChapters(count || totalChapters);
      onToast('All 78 chapters cached for offline study', 'ok');
    } catch {
      onToast('Could not finish offline download', 'bad');
    } finally {
      setDownloading(false);
    }
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onerror = () => onToast('Could not read the selected file', 'bad');
    reader.onload = () => {
      const res = parseBackupFile(String(reader.result || ''), index);
      if (!res.ok) {
        onToast(res.error, 'bad');
        return;
      }
      setPendingImport({
        state: res.state,
        attemptCount: res.attemptCount,
        bookmarkCount: res.bookmarkCount,
      });
    };
    reader.readAsText(file);
  };

  const attemptCount = Object.keys(progress.att).length;
  const bookmarkCount = Object.keys(progress.bm).length;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-6 pb-12">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          Login, Special Access &amp; Settings
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Sign in with Google, activate your Special Access pass, and customize themes, AI voice, and study preferences.
        </p>
      </div>

      {/* Special Access Pass Card (Login & VIP Unlock) */}
      <section
        data-testid="settings-special-access-card"
        className={`rounded-2xl border p-5 sm:p-6 space-y-4 ${
          specialAccessUnlocked
            ? 'border-emerald-400/60 bg-gradient-to-br from-emerald-50/90 via-white to-blue-50/40 dark:from-emerald-950/30 dark:via-[#11182B] dark:to-[#0F172A]'
            : 'border-amber-300/80 dark:border-amber-500/35 bg-gradient-to-br from-amber-50/90 via-white to-blue-50/40 dark:from-[#1B1914] dark:via-[#11182B] dark:to-[#0F172A]'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                specialAccessUnlocked
                  ? 'bg-emerald-600 text-white'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-300/60'
              }`}
            >
              {specialAccessUnlocked ? (
                <ShieldCheck className="w-5 h-5" />
              ) : (
                <Lock className="w-5 h-5" />
              )}
            </div>
            <div>
              <div
                className={`text-[11px] font-bold uppercase tracking-wider ${
                  specialAccessUnlocked
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-300'
                }`}
              >
                {specialAccessUnlocked ? 'Special Access Active · All Resources Unlocked' : 'Special Access Pass'}
              </div>
              <h2 className="font-display font-bold text-base text-slate-900 dark:text-white mt-0.5">
                {specialAccessUnlocked
                  ? 'Full AI Visual Solutions & Premium Resources Enabled'
                  : 'Enter Special Access Code to Unlock All Resources'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                {specialAccessUnlocked
                  ? 'You now have unrestricted access to AI Visual Solutions with concept diagrams, Topic Visual Lab, In-App Lens Deep Solve, and Fresh ExamPrepKaro AI Non-PYQ paper generation.'
                  : 'Enter your Special Access code below to unlock AI Visual Solutions, Topic Visual Concept Diagrams, In-App Lens Deep Solve, and Fresh ExamPrepKaro Non-PYQ AI Paper Generation.'}
              </p>
            </div>
          </div>

          {specialAccessUnlocked && (
            <button
              type="button"
              data-testid="settings-lock-access-btn"
              onClick={onLockSpecialAccess}
              className="min-h-[38px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#162038] hover:border-rose-400 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5" />
              Lock Access
            </button>
          )}
        </div>

        {!specialAccessUnlocked && (
          <form onSubmit={handleSubmitAccessCode} className="space-y-2">
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="password"
                  data-testid="settings-access-code-input"
                  value={accessCodeInput}
                  onChange={(e) => {
                    setAccessCodeInput(e.target.value);
                    if (accessError) setAccessError(null);
                  }}
                  placeholder="Enter Special Access code..."
                  aria-label="Special Access code"
                  className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                />
              </div>
              <button
                type="submit"
                data-testid="settings-unlock-access-btn"
                className="min-h-[42px] px-5 rounded-xl bg-[#0F4C81] hover:bg-[#1D4ED8] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Unlock className="w-4 h-4" />
                Unlock Special Access
              </button>
            </div>
            {accessError && (
              <p
                role="alert"
                data-testid="settings-access-error"
                className="text-xs font-semibold text-rose-600 dark:text-rose-400"
              >
                {accessError}
              </p>
            )}
          </form>
        )}
      </section>

      {/* Google Login & Gemini AI Service Management */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] divide-y divide-slate-100 dark:divide-slate-800">
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Google user avatar'}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-full border border-slate-200 dark:border-slate-700 shrink-0"
              />
            ) : (
              <div className="w-11 h-11 rounded-full bg-blue-600/12 dark:bg-blue-500/20 text-blue-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                <Cloud className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                {user ? user.displayName || 'Signed in with Google' : 'Google Account & Cloud Sync'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {user
                  ? `${user.email || ''} · ${cloudSynced ? 'Cloud synced' : 'Syncing...'}`
                  : 'Sign in with Google to sync study plans, notes, and AI preferences across devices.'}
              </p>
            </div>
          </div>

          {user ? (
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#162038] hover:border-rose-400 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={authLoading}
              onClick={onSignInGoogle}
              className="min-h-[42px] px-4 rounded-xl bg-[#0F4C81] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>{authLoading ? 'Connecting...' : 'Sign in with Google'}</span>
            </button>
          )}
        </div>

        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
              <Globe className="w-4 h-4 text-blue-600" />
              Live Internet Search Grounding
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Verify JEE formulas, NCERT facts, and solutions against live web references.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateAISettings({
                ...aiSettings,
                searchGrounding: !aiSettings.searchGrounding,
              })
            }
            className={`min-h-[38px] px-4 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              aiSettings.searchGrounding
                ? 'border-blue-700 bg-blue-700 text-white'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#162038] text-slate-700 dark:text-slate-300'
            }`}
          >
            {aiSettings.searchGrounding ? 'Enabled (Live Web)' : 'Disabled'}
          </button>
        </div>

        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-500" />
              Reasoning Depth
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Choose Fast for quick exam shortcuts or Deep STEM for multi-step derivations.
            </p>
          </div>
          <div className="inline-grid grid-cols-2 p-1 rounded-xl bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 shrink-0">
            {(
              [
                ['fast', 'Fast'],
                ['deep', 'Deep STEM'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => onUpdateAISettings({...aiSettings, reasoningMode: mode})}
                className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  aiSettings.reasoningMode === mode
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Preferred Solution Style
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Controls how solutions are explained across Practice and Mock Review.
            </p>
          </div>
          <div className="inline-grid grid-cols-3 p-1 rounded-xl bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 shrink-0">
            {(
              [
                ['exam_shortcut', 'Shortcut'],
                ['detailed_steps', 'Detailed'],
                ['concept_first', 'Concept'],
              ] as const
            ).map(([style, label]) => (
              <button
                key={style}
                type="button"
                onClick={() => onUpdateAISettings({...aiSettings, solutionStyle: style})}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  aiSettings.solutionStyle === style
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {aiHistory.length > 0 && (
          <div className="p-5 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Recent Activity ({aiHistory.length})
            </h3>
            <div className="space-y-2 max-h-[180px] overflow-y-auto">
              {aiHistory.slice(0, 6).map((item) => (
                <div
                  key={item.id}
                  className="px-3 py-2 rounded-xl bg-[#FAF9F5] dark:bg-[#0C1222] border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                    {item.title}
                  </span>
                  <span className="text-[11px] uppercase font-mono text-blue-700 dark:text-sky-400 shrink-0">
                    {item.kind}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Modern Study Settings (includes AI Voice Replies!) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] divide-y divide-slate-100 dark:divide-slate-800">
        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
              <Volume2 className="w-4 h-4 text-blue-600" />
              Voice Replies (Text + Voice Mode)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Have Tom and your animated JEE teachers speak explanations aloud alongside text.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateModernPrefs({
                ...modernPrefs,
                voiceEnabled: !(modernPrefs.voiceEnabled ?? true),
              })
            }
            className={`min-h-[36px] px-4 rounded-xl border text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
              modernPrefs.voiceEnabled ?? true
                ? 'border-blue-700 bg-blue-700 text-white'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#162038] text-slate-700 dark:text-slate-300'
            }`}
          >
            {modernPrefs.voiceEnabled ?? true ? 'On' : 'Off'}
          </button>
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
              <Copy className="w-4 h-4 text-blue-600" />
              Auto-Copy Question While Searching
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Automatically copies the full question text to your clipboard during in-app search or faculty chat.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateModernPrefs({...modernPrefs, autoCopyOnSearch: !modernPrefs.autoCopyOnSearch})
            }
            className={`min-h-[36px] px-4 rounded-xl border text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
              modernPrefs.autoCopyOnSearch
                ? 'border-blue-700 bg-blue-700 text-white'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#162038] text-slate-700 dark:text-slate-300'
            }`}
          >
            {modernPrefs.autoCopyOnSearch ? 'On' : 'Off'}
          </button>
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
              <BookOpen className="w-4 h-4 text-emerald-600" />
              Auto-Reveal Official Solution
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Immediately expand the verified official solution right after you check an answer.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateModernPrefs({...modernPrefs, autoShowSolution: !modernPrefs.autoShowSolution})
            }
            className={`min-h-[36px] px-4 rounded-xl border text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
              modernPrefs.autoShowSolution
                ? 'border-blue-700 bg-blue-700 text-white'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#162038] text-slate-700 dark:text-slate-300'
            }`}
          >
            {modernPrefs.autoShowSolution ? 'On' : 'Off'}
          </button>
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
              <Volume2 className="w-4 h-4 text-sky-600" />
              Answer Sound Feedback
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Play a subtle chime when your answer is marked correct (+4) or wrong (−1).
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateModernPrefs({...modernPrefs, soundFeedback: !modernPrefs.soundFeedback})
            }
            className={`min-h-[36px] px-4 rounded-xl border text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
              modernPrefs.soundFeedback
                ? 'border-blue-700 bg-blue-700 text-white'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#162038] text-slate-700 dark:text-slate-300'
            }`}
          >
            {modernPrefs.soundFeedback ? 'On' : 'Off'}
          </button>
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-amber-500" />
              Show Per-Question Timer
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Display the live stopwatch in the Practice top bar to track JEE speed.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateModernPrefs({...modernPrefs, showTimer: !modernPrefs.showTimer})
            }
            className={`min-h-[36px] px-4 rounded-xl border text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
              modernPrefs.showTimer
                ? 'border-blue-700 bg-blue-700 text-white'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#162038] text-slate-700 dark:text-slate-300'
            }`}
          >
            {modernPrefs.showTimer ? 'On' : 'Off'}
          </button>
        </div>
      </section>

      {/* Appearance & Typography */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] divide-y divide-slate-100 dark:divide-slate-800">
        <div className="p-5 space-y-3.5">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Editorial Studio Theme
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Choose from Warm Paper Light, Deep Obsidian Dark, True Black AMOLED, or Eye-Care Sepia.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {(
              [
                {
                  id: 'light',
                  label: 'Warm Paper',
                  sub: 'Editorial bright',
                  swatch: 'bg-[#F6F5F0] border-slate-300',
                  icon: Sun,
                },
                {
                  id: 'dark',
                  label: 'Deep Obsidian',
                  sub: 'Sapphire slate',
                  swatch: 'bg-[#0A0E17] border-blue-500/60',
                  icon: Moon,
                },
                {
                  id: 'amoled',
                  label: 'AMOLED Black',
                  sub: 'True OLED',
                  swatch: 'bg-black border-amber-400',
                  icon: Moon,
                },
                {
                  id: 'sepia',
                  label: 'Warm Sepia',
                  sub: 'Eye comfort',
                  swatch: 'bg-[#F4EEE0] border-amber-400',
                  icon: Sun,
                },
              ] as const
            ).map((opt) => {
              const active = theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeTheme(opt.id)}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    active
                      ? 'border-blue-700 bg-blue-50/70 dark:bg-blue-500/15 ring-2 ring-blue-600/25'
                      : 'border-slate-200 dark:border-slate-800 hover:border-blue-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className={`w-6 h-6 rounded-lg border ${opt.swatch}`} />
                    {active && <Check className="w-4 h-4 text-blue-700 dark:text-sky-400" />}
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">{opt.label}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{opt.sub}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Question Text Size</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Adjust equation and stem reading size inside practice screens.
            </p>
          </div>
          <div className="inline-grid grid-cols-3 p-1 rounded-xl bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800">
            {(
              [
                ['compact', 'Compact'],
                ['standard', 'Standard'],
                ['large', 'Large'],
              ] as Array<[FontScale, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => onChangeFontScale(key)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                  fontScale === key
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-5 space-y-2.5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
            <Keyboard className="w-4 h-4 text-blue-600" />
            Practice Keyboard Shortcuts
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            {[
              ['A–D', 'Select MCQ option'],
              ['Enter', 'Check / Next question'],
              ['← / →', 'Prev / Next question'],
              ['S', 'Toggle Official Solution'],
              ['B', 'Bookmark question'],
              ['P', 'Open Question Palette'],
            ].map(([k, desc]) => (
              <div
                key={k}
                className="px-3 py-2 rounded-xl bg-[#FAF9F5] dark:bg-[#0C1222] border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2"
              >
                <span className="font-mono font-bold text-blue-700 dark:text-sky-400">{k}</span>
                <span className="text-slate-600 dark:text-slate-300 truncate">{desc}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Offline Pack & App Install */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] divide-y divide-slate-100 dark:divide-slate-800">
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Offline Question Bank
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
              {cachedChapters} / {totalChapters} chapters saved on this device.
            </p>
            {downloading && (
              <div className="mt-3 max-w-xs">
                <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-blue-700 transition-all"
                    style={{
                      width: `${Math.round((100 * dlProgress.done) / Math.max(1, dlProgress.total))}%`,
                    }}
                  />
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                  Downloading {dlProgress.done} / {dlProgress.total} chapters...
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={downloading}
            onClick={() => void handleDownloadOffline()}
            className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#162038] hover:border-blue-500 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
          >
            {cachedChapters >= totalChapters ? (
              <>
                <Check className="w-4 h-4 text-emerald-500" />
                <span>All Cached</span>
              </>
            ) : (
              <>
                <CloudDownload className="w-4 h-4 text-blue-600" />
                <span>{downloading ? 'Caching...' : 'Download All'}</span>
              </>
            )}
          </button>
        </div>

        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Install as App</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Add JEE CRUSH ♥️ to your home screen or desktop for full-screen native launch.
            </p>
          </div>
          <PWAInstallButton showFallback />
        </div>
      </section>

      {/* Backup & Restore */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] divide-y divide-slate-100 dark:divide-slate-800">
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Download Backup</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
              Export {attemptCount} attempts and {bookmarkCount} bookmarks as a .json file.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              exportProgressJson(progress);
              onToast('Backup .json downloaded', 'ok');
            }}
            className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#162038] hover:border-blue-500 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download .json</span>
          </button>
        </div>

        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Restore from Backup
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Import a JEE CRUSH .json backup file.
            </p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFilePick}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#162038] hover:border-blue-500 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Choose file</span>
          </button>
        </div>

        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-rose-600 dark:text-rose-400">
              Reset Local Progress
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Clears every attempt, bookmark, mistake, and mock history stored in this browser.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="min-h-[42px] px-4 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>Reset</span>
          </button>
        </div>
      </section>

      {/* Creator Card */}
      <CreatorCard compact />

      {/* Restore Confirmation Modal */}
      {pendingImport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setPendingImport(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#11182B] border border-slate-200 dark:border-slate-800 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Replace current progress?
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 tabular-nums">
              This backup contains{' '}
              <strong className="text-slate-900 dark:text-white">
                {pendingImport.attemptCount}
              </strong>{' '}
              attempted questions and{' '}
              <strong className="text-slate-900 dark:text-white">
                {pendingImport.bookmarkCount}
              </strong>{' '}
              bookmarks.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-800 text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onRestoreProgress(pendingImport.state);
                  setPendingImport(null);
                  onToast('Backup restored successfully', 'ok');
                }}
                className="min-h-[42px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
              >
                Restore Backup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Confirmation Modal */}
      {confirmReset && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setConfirmReset(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#11182B] border border-slate-200 dark:border-slate-800 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Clear all progress?
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
              This removes all attempts, bookmarks, mistakes, and mock history from this browser and
              cannot be undone.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-800 text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetProgress();
                  setConfirmReset(false);
                  onToast('All progress cleared', 'ok');
                }}
                className="min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold cursor-pointer"
              >
                Clear Everything
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
