import React, {useMemo, useState} from 'react';
import {
  Atom,
  Bot,
  ChevronRight,
  FlaskConical,
  Globe,
  Layers,
  Play,
  ScanSearch,
  Search,
  ShieldCheck,
  Sigma,
  Sparkles,
  X,
} from 'lucide-react';
import {SUBJECT_BANNER_MAP, TEACHER_LIST, VISUAL_ASSETS} from '../lib/assets';
import {computeUidStats} from '../lib/progressStore';
import {
  BANK_MODE_META,
  getChapterTopics,
  isMetaImportantModelCandidate,
  isOrdinary2021To2026,
} from '../lib/questionClassifier';
import type {
  AttemptRecord,
  BankMode,
  ChapterIndex,
  LastSessionPointer,
  MainTab,
  PYQIndex,
  StudyGoalConfig,
  SubjectKey,
} from '../types';
import {CreatorCard} from './CreatorCard';
import {ProgressRing} from './MathContent';
import {VisualBanner} from './VisualBanner';

interface SubjectsViewProps {
  index: PYQIndex;
  activeSub: SubjectKey;
  bankMode: BankMode;
  top1500Uids: Set<string>;
  attempts: Record<string, AttemptRecord>;
  todayCount: number;
  streak: number;
  studyGoal: StudyGoalConfig;
  lastSession?: LastSessionPointer;
  onSelectSub: (sub: SubjectKey) => void;
  onSelectBankMode: (mode: BankMode) => void;
  onOpenChapter: (ch: ChapterIndex, mode: BankMode) => void;
  onResumeLast: (ptr: LastSessionPointer) => void;
  onNavigateTab: (tab: MainTab) => void;
}

type ChapterFilter = 'all' | 'not_started' | 'in_progress' | 'weak';

const SUB_ICONS: Record<SubjectKey, React.FC<{className?: string}>> = {
  ph: Atom,
  ch: FlaskConical,
  ma: Sigma,
};

export const SubjectsView: React.FC<SubjectsViewProps> = ({
  index,
  activeSub,
  bankMode,
  top1500Uids,
  attempts,
  todayCount,
  streak,
  studyGoal,
  lastSession,
  onSelectSub,
  onSelectBankMode,
  onOpenChapter,
  onResumeLast,
  onNavigateTab,
}) => {
  const [filter, setFilter] = useState<ChapterFilter>('all');
  const [query, setQuery] = useState('');

  const subject = useMemo(
    () => index.subjects.find((s) => s.k === activeSub) || index.subjects[0],
    [index, activeSub],
  );

  const filterUidsForMode = useMemo(() => {
    return (uids: string[], mode: BankMode): string[] => {
      if (mode === 'top1500') {
        return uids.filter((u) => top1500Uids.has(u));
      }
      if (mode === 'ordinary2021_2026') {
        return uids.filter((u) => {
          const meta = index.qMeta[u];
          return meta ? isOrdinary2021To2026(meta[2]) : false;
        });
      }
      return uids.filter((u) => isMetaImportantModelCandidate(u, index));
    };
  }, [index, top1500Uids]);

  const globalModeCounts = useMemo(() => {
    const allUids = index.subjects.flatMap((s) => s.chs.flatMap((c) => c.uids));
    return {
      top1500: filterUidsForMode(allUids, 'top1500').length,
      ordinary2021_2026: filterUidsForMode(allUids, 'ordinary2021_2026').length,
      model_based: filterUidsForMode(allUids, 'model_based').length,
    };
  }, [index, filterUidsForMode]);

  const subModeUids = useMemo(
    () => filterUidsForMode(subject.chs.flatMap((c) => c.uids), bankMode),
    [subject, bankMode, filterUidsForMode],
  );
  const subStats = useMemo(
    () => computeUidStats(subModeUids, attempts),
    [subModeUids, attempts],
  );

  const chapterRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return subject.chs
      .map((ch) => {
        const modeUids = filterUidsForMode(ch.uids, bankMode);
        const topics = getChapterTopics(ch.id, ch.name, ch.subKey);
        return {
          ch,
          modeUids,
          topicCount: Math.max(1, topics.length - 1),
          stats: computeUidStats(modeUids, attempts),
        };
      })
      .filter(({ch, stats}) => {
        if (q && !ch.name.toLowerCase().includes(q)) return false;
        if (filter === 'not_started') return stats.attempted === 0;
        if (filter === 'in_progress') return stats.attempted > 0 && stats.attempted < stats.total;
        if (filter === 'weak') return stats.attempted >= 3 && stats.accuracy < 60;
        return true;
      });
  }, [subject, bankMode, attempts, filter, query, filterUidsForMode]);

  const pctDone = subStats.total > 0 ? Math.round((100 * subStats.attempted) / subStats.total) : 0;
  const goalPct = Math.min(100, Math.round((100 * todayCount) / Math.max(1, studyGoal.dailyGoal)));
  const subjectBanner = SUBJECT_BANNER_MAP[subject.k];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-6">
      {/* Nordic-Editorial Academic Studio Hero */}
      <VisualBanner
        src={VISUAL_ASSETS.heroStudio}
        alt="JEE CRUSH editorial study studio workspace"
        fallbackGradient="from-[#0A0E17] via-[#0F2C4C] to-[#111827]"
        className="p-5 sm:p-7"
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="max-w-xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-amber-300">
              JEE CRUSH ♥️ · Created by Jaswant P
            </p>
            <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-white tracking-tight mt-1">
              Academic Studio &amp; JEE Main Prep Arena
            </h1>
            <p className="text-xs sm:text-sm text-slate-200/90 mt-2 leading-relaxed">
              4,294+ real JEE Main PYQs (2019–2026) with +4/−1 marking, split-screen Rough Pad, ExamPrepKaro Non-PYQ 3-subject CBT mocks, animated subject faculty, and Tom your study creature.
            </p>

            {/* Crisp Single-Row Hero Action Bar */}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                data-testid="hero-80-pyq-btn"
                onClick={() => onNavigateTab('web_pyqs')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shadow-sm"
              >
                <Globe className="w-3.5 h-3.5 text-sky-200" />
                80-PYQ Chapter Fetch
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('mock')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-400 text-slate-950 hover:bg-amber-300 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shadow-xs"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                ExamPrepKaro Non-PYQ Mock
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('lens')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/14 hover:bg-white/22 border border-white/15 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <ScanSearch className="w-3.5 h-3.5" />
                In-App Lens
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('assistant')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/14 hover:bg-white/22 border border-white/15 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Bot className="w-3.5 h-3.5" />
                Teachers &amp; Tom
              </button>
            </div>
          </div>

          {/* Today's Goal Compact Strip */}
          <div className="rounded-xl bg-black/35 backdrop-blur-md border border-white/12 px-4 py-3.5 sm:min-w-[230px]">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-300">
              <span>{studyGoal.targetExam}</span>
              <span className="font-mono text-amber-300 tabular-nums">{streak}d streak</span>
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-2">
              <div className="font-display font-bold text-xl text-white tabular-nums">
                {todayCount}
                <span className="text-xs font-medium text-slate-400">
                  /{studyGoal.dailyGoal} today
                </span>
              </div>
              <span className="text-xs font-semibold text-emerald-300 tabular-nums">
                {goalPct}%
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-amber-400 transition-all duration-300"
                style={{width: `${goalPct}%`}}
              />
            </div>
          </div>
        </div>
      </VisualBanner>

      {/* Meet Tom (Friendly Creature) & Animated JEE Faculty Strip */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-bold text-base text-slate-900 dark:text-white">
              Meet Tom &amp; Your Animated JEE Faculty
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tap any mentor for instant text + voice doubt solving across Physics, Chemistry &amp; Mathematics
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('assistant')}
            className="text-xs font-bold text-blue-700 dark:text-sky-400 hover:underline cursor-pointer shrink-0"
          >
            Open Classroom →
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {TEACHER_LIST.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onNavigateTab('assistant')}
              className="group text-left rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0F172A] hover:border-blue-500 hover:-translate-y-0.5 p-3.5 transition-all cursor-pointer shadow-xs"
            >
              <div className="flex items-center gap-3">
                <img
                  src={t.avatar}
                  alt={t.name}
                  className="w-13 h-13 rounded-2xl object-cover border-2 border-slate-100 dark:border-slate-800 group-hover:scale-105 transition-transform shrink-0"
                />
                <div className="min-w-0">
                  <div className="font-display font-bold text-sm text-slate-900 dark:text-white truncate">
                    {t.name}
                  </div>
                  <div className="text-xs font-semibold text-blue-600 dark:text-sky-400">
                    {t.id === 'tom' ? 'Friendly Creature' : t.shortName.split('·')[1]?.trim()}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {t.id === 'tom' ? 'Celestial Owl-Fox Companion' : t.role}
                  </div>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Resume Last Session Banner */}
      {lastSession && (
        <button
          type="button"
          onClick={() => onResumeLast(lastSession)}
          className="w-full rounded-2xl border border-blue-200 dark:border-blue-900/70 bg-blue-50/70 dark:bg-blue-950/30 hover:bg-blue-100/70 dark:hover:bg-blue-950/50 px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-[#0F4C81] text-white flex items-center justify-center shrink-0">
              <Play className="w-4 h-4 fill-current ml-0.5" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-blue-700 dark:text-sky-300">
                Continue practicing
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                {lastSession.chName} · Question {lastSession.indexInChapter + 1}
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-blue-700 dark:text-sky-400 shrink-0" />
        </button>
      )}

      {/* Bank Mode Selector */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-700 dark:text-sky-400" />
            <h2 className="font-display font-bold text-sm text-slate-900 dark:text-white">
              Question Bank Track
            </h2>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 hidden sm:inline">
            {BANK_MODE_META[bankMode].description}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {(['top1500', 'ordinary2021_2026', 'model_based'] as BankMode[]).map((mode) => {
            const active = bankMode === mode;
            const meta = BANK_MODE_META[mode];
            const count = globalModeCounts[mode];
            return (
              <button
                key={mode}
                type="button"
                onClick={() => onSelectBankMode(mode)}
                className={`text-left rounded-2xl border p-3.5 sm:p-4 transition-all cursor-pointer ${
                  active
                    ? 'border-blue-700 bg-blue-50/70 dark:bg-blue-500/12 shadow-xs'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] hover:border-blue-400/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-display font-bold text-sm ${
                      active
                        ? 'text-blue-800 dark:text-sky-300'
                        : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {meta.label}
                  </span>
                  <span className="font-mono text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                    {count.toLocaleString()}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                  {meta.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Subject Switcher + Bespoke Subject Visual Banner */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Choose subject"
            className="inline-grid grid-cols-3 p-1 rounded-xl bg-slate-200/75 dark:bg-[#11182B] border border-slate-200 dark:border-slate-800 self-stretch sm:self-auto"
          >
            {index.subjects.map((s) => {
              const Icon = SUB_ICONS[s.k];
              const active = s.k === activeSub;
              const activeClass =
                s.k === 'ph'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : s.k === 'ch'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-indigo-600 text-white shadow-xs';
              return (
                <button
                  key={s.k}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    onSelectSub(s.k);
                    setFilter('all');
                    setQuery('');
                  }}
                  className={`min-h-[40px] px-4 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap cursor-pointer ${
                    active
                      ? activeClass
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{s.short}</span>
                </button>
              );
            })}
          </div>

          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>Every chapter is organized by JEE Main syllabus sub-topics</span>
          </div>
        </div>

        <VisualBanner
          src={subjectBanner.src}
          alt={subjectBanner.alt}
          fallbackGradient={subjectBanner.gradientFallback}
          className="p-5 sm:p-6"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <p className={`text-[11px] font-semibold uppercase tracking-[0.14em] ${subjectBanner.accentClass}`}>
                {BANK_MODE_META[bankMode].label} · {subject.chs.length} Chapters
              </p>
              <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-white tracking-tight mt-0.5">
                {subject.n}
              </h2>
              <p className="text-xs sm:text-sm text-slate-200/85 mt-1">
                {subjectBanner.subtitle}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 sm:min-w-[290px]">
              <div className="rounded-xl bg-black/35 backdrop-blur-md border border-white/12 px-3 py-2.5">
                <div className="font-display font-bold text-lg text-white tabular-nums">
                  {subStats.attempted}
                  <span className="text-xs font-normal text-slate-400">/{subStats.total}</span>
                </div>
                <div className="text-[11px] text-slate-300 tabular-nums">Solved · {pctDone}%</div>
              </div>
              <div className="rounded-xl bg-black/35 backdrop-blur-md border border-white/12 px-3 py-2.5">
                <div className="font-display font-bold text-lg text-emerald-300 tabular-nums">
                  {subStats.correct}
                </div>
                <div className="text-[11px] text-slate-300">Correct</div>
              </div>
              <div className="rounded-xl bg-black/35 backdrop-blur-md border border-white/12 px-3 py-2.5">
                <div className="font-display font-bold text-lg text-white tabular-nums">
                  {subStats.accuracy}%
                </div>
                <div className="text-[11px] text-slate-300">Accuracy</div>
              </div>
            </div>
          </div>
        </VisualBanner>
      </div>

      {/* Chapter Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${subject.short} chapters...`}
            className="w-full min-h-[40px] pl-10 pr-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#11182B] border border-slate-200 dark:border-slate-800 overflow-x-auto">
          {(
            [
              ['all', 'All'],
              ['not_started', 'Not started'],
              ['in_progress', 'In progress'],
              ['weak', 'Weak (<60%)'],
            ] as Array<[ChapterFilter, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === key
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Chapter Grid */}
      {chapterRows.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] p-10 text-center">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No chapters match this filter.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {chapterRows.map(({ch, stats, topicCount}) => {
            const donePct = stats.total > 0 ? Math.round((100 * stats.attempted) / stats.total) : 0;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => onOpenChapter(ch, bankMode)}
                className="group text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] hover:border-blue-500 dark:hover:border-sky-400/70 p-4 flex items-center gap-3.5 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 cursor-pointer"
              >
                <ProgressRing
                  total={Math.max(1, stats.total)}
                  attempted={stats.attempted}
                  correct={stats.correct}
                  size={42}
                />

                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-semibold text-slate-900 dark:text-white group-hover:text-blue-700 dark:group-hover:text-sky-300 truncate transition-colors">
                    {ch.name}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>
                      {stats.attempted}/{stats.total} Qs
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{topicCount} topics</span>
                    {stats.attempted > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            stats.accuracy >= 70
                              ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                              : stats.accuracy < 50
                                ? 'text-rose-600 dark:text-rose-400 font-medium'
                                : 'text-amber-600 dark:text-amber-400 font-medium'
                          }
                        >
                          {stats.accuracy}% acc
                        </span>
                      </>
                    )}
                  </div>
                  <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        activeSub === 'ph'
                          ? 'bg-sky-600 dark:bg-sky-400'
                          : activeSub === 'ch'
                            ? 'bg-emerald-600 dark:bg-emerald-400'
                            : 'bg-indigo-600 dark:bg-indigo-400'
                      }`}
                      style={{width: `${donePct}%`}}
                    />
                  </div>
                </div>

                <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all shrink-0" />
              </button>
            );
          })}
        </div>
      )}

      {/* Creator Showcase Card — Jaswant P · 12th STD · JEE CENTRE SIVAGANGAI */}
      <CreatorCard />
    </div>
  );
};
