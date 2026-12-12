import React, {useMemo} from 'react';
import {ChevronRight} from 'lucide-react';
import {VISUAL_ASSETS} from '../lib/assets';
import {computeDailyActivity, computeUidStats} from '../lib/progressStore';
import {DIFF_LABELS} from '../lib/richMath';
import type {AttemptRecord, ChapterIndex, DifficultyCode, PYQIndex} from '../types';
import {VisualBanner} from './VisualBanner';

interface StatsViewProps {
  index: PYQIndex;
  attempts: Record<string, AttemptRecord>;
  bookmarks: Record<string, 1>;
  onOpenChapter: (ch: ChapterIndex) => void;
}

export const StatsView: React.FC<StatsViewProps> = ({
  index,
  attempts,
  bookmarks,
  onOpenChapter,
}) => {
  const allUids = useMemo(() => Object.keys(index.qMeta), [index]);
  const overall = useMemo(() => computeUidStats(allUids, attempts), [allUids, attempts]);
  const activity = useMemo(() => computeDailyActivity(attempts, 14), [attempts]);
  const bookmarkCount = Object.keys(bookmarks).length;

  const subjectRows = useMemo(
    () =>
      index.subjects.map((sub) => {
        const uids = sub.chs.flatMap((c) => c.uids);
        return {sub, stats: computeUidStats(uids, attempts)};
      }),
    [index, attempts],
  );

  const weakChapters = useMemo(() => {
    const out: Array<{ch: ChapterIndex; subName: string; attempted: number; accuracy: number}> = [];
    for (const sub of index.subjects) {
      for (const ch of sub.chs) {
        const st = computeUidStats(ch.uids, attempts);
        if (st.attempted >= 3 && st.accuracy < 60) {
          out.push({ch, subName: sub.short, attempted: st.attempted, accuracy: st.accuracy});
        }
      }
    }
    return out.sort((a, b) => a.accuracy - b.accuracy).slice(0, 8);
  }, [index, attempts]);

  const yearRows = useMemo(() => {
    return index.years.map((yr) => {
      const uids = allUids.filter((u) => index.qMeta[u][2] === yr);
      return {yr, stats: computeUidStats(uids, attempts)};
    });
  }, [index, allUids, attempts]);

  const diffRows = useMemo(() => {
    return ([0, 1, 2] as DifficultyCode[]).map((d) => {
      const uids = allUids.filter((u) => index.qMeta[u][3] === d);
      return {d, label: DIFF_LABELS[d], stats: computeUidStats(uids, attempts)};
    });
  }, [index, allUids, attempts]);

  const maxDay = Math.max(4, ...activity.series.map((s) => s.total));

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-6">
      <VisualBanner
        src={VISUAL_ASSETS.analyticsMastery}
        alt="JEE CRUSH Progress Analytics and Mastery Radar"
        fallbackGradient="from-slate-950 via-indigo-950 to-sky-950"
        className="p-5 sm:p-6"
      >
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-sky-300">
          JEE CRUSH ♥️ · Performance Radar
        </p>
        <h1 className="font-display font-extrabold text-2xl sm:text-3xl tracking-tight text-white mt-1">
          Progress Analytics &amp; Mastery
        </h1>
        <p className="text-xs sm:text-sm text-slate-200/90 mt-1">
          Real-time accuracy, 14-day practice momentum, and chapter radar across all{' '}
          {index.totalQuestions.toLocaleString()} JEE Main PYQs.
        </p>
      </VisualBanner>

      {/* Top 4-Column KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] p-4 sm:p-5">
          <div className="text-2xl sm:text-3xl font-bold font-display text-slate-900 dark:text-white tabular-nums">
            {overall.attempted}
            <span className="text-sm font-medium text-slate-400">/{overall.total}</span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            Questions solved ({overall.total ? ((100 * overall.attempted) / overall.total).toFixed(1) : 0}%)
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] p-4 sm:p-5">
          <div className="text-2xl sm:text-3xl font-bold font-display text-emerald-600 dark:text-emerald-400 tabular-nums">
            {overall.accuracy}%
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {overall.correct} correct · {overall.wrong} wrong
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] p-4 sm:p-5">
          <div className="text-2xl sm:text-3xl font-bold font-display text-slate-900 dark:text-white tabular-nums">
            {activity.streak}d
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            Active streak · {activity.todayCount} solved today
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] p-4 sm:p-5">
          <div className="text-2xl sm:text-3xl font-bold font-display text-slate-900 dark:text-white tabular-nums">
            {bookmarkCount}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Bookmarked for revision
          </div>
        </div>
      </div>

      {/* 14-Day Activity Chart + Subject Mastery */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Last 14 Days Practice
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {activity.series.reduce((sum, x) => sum + x.total, 0)} questions
            </span>
          </div>

          <div className="h-36 flex items-end gap-1.5 sm:gap-2 pt-2">
            {activity.series.map((d) => {
              const hPct = d.total > 0 ? Math.max(10, Math.round((100 * d.total) / maxDay)) : 4;
              return (
                <div
                  key={d.dateKey}
                  title={`${d.label}: ${d.total} solved (${d.correct} correct)`}
                  className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end"
                >
                  <div className="w-full flex-1 flex items-end">
                    <div
                      className={`w-full rounded-t-md transition-all ${
                        d.total > 0
                          ? 'bg-indigo-600 dark:bg-indigo-400'
                          : 'bg-slate-200/80 dark:bg-slate-800'
                      }`}
                      style={{height: `${hPct}%`}}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
            <span>{activity.series[0]?.label}</span>
            <span>Today</span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] p-5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
            Subject Mastery
          </h2>
          <div className="space-y-4">
            {subjectRows.map(({sub, stats}) => {
              const pct = stats.total > 0 ? Math.round((100 * stats.attempted) / stats.total) : 0;
              return (
                <div key={sub.k}>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-semibold text-slate-900 dark:text-white">{sub.n}</span>
                    <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                      {stats.attempted}/{stats.total} · {stats.accuracy}% acc
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-indigo-600 dark:bg-indigo-400 transition-all"
                      style={{width: `${pct}%`}}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Weak Chapters Radar */}
      {weakChapters.length > 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Chapters Needing Attention
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Chapters with at least 3 attempts and accuracy below 60%.
            </p>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {weakChapters.map((w) => (
              <button
                key={w.ch.id}
                type="button"
                onClick={() => onOpenChapter(w.ch)}
                className="w-full text-left px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-[#151E35] flex items-center justify-between gap-4 transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {w.ch.name}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {w.subName} · {w.attempted} attempted ·{' '}
                    <span className="text-rose-600 dark:text-rose-400 font-medium">
                      {w.accuracy}% accuracy
                    </span>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Year & Difficulty Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">By Exam Year</h2>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
            {yearRows.map(({yr, stats}) => (
              <div key={yr} className="px-5 py-3 flex items-center justify-between tabular-nums">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  JEE Main {yr}
                </span>
                <div className="flex items-center gap-4 text-slate-500 dark:text-slate-400">
                  <span>
                    {stats.attempted}/{stats.total}
                  </span>
                  <span className="w-14 text-right font-mono font-semibold text-slate-800 dark:text-slate-200">
                    {stats.attempted > 0 ? `${stats.accuracy}%` : '—'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] overflow-hidden self-start">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">By Difficulty</h2>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
            {diffRows.map(({d, label, stats}) => (
              <div key={d} className="px-5 py-3.5 flex items-center justify-between tabular-nums">
                <span className="font-semibold text-slate-800 dark:text-slate-200">{label}</span>
                <div className="flex items-center gap-4 text-slate-500 dark:text-slate-400">
                  <span>
                    {stats.attempted}/{stats.total}
                  </span>
                  <span className="w-14 text-right font-mono font-semibold text-slate-800 dark:text-slate-200">
                    {stats.attempted > 0 ? `${stats.accuracy}%` : '—'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
