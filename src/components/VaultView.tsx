import React, {useMemo, useState} from 'react';
import {AlertTriangle, Bookmark, ChevronRight, Play} from 'lucide-react';
import type {AttemptRecord, PYQIndex, SubjectKey} from '../types';

interface VaultViewProps {
  mode: 'saved' | 'mistakes';
  index: PYQIndex;
  attempts: Record<string, AttemptRecord>;
  bookmarks: Record<string, 1>;
  onOpenUids: (title: string, subtitle: string, uids: string[]) => void;
}

export const VaultView: React.FC<VaultViewProps> = ({
  mode,
  index,
  attempts,
  bookmarks,
  onOpenUids,
}) => {
  const [groupBy, setGroupBy] = useState<'chapter' | 'year'>('chapter');
  const [subFilter, setSubFilter] = useState<'all' | SubjectKey>('all');

  const matchingUids = useMemo(() => {
    const out: string[] = [];
    for (const [uid, meta] of Object.entries(index.qMeta)) {
      const sub = index.subjects[meta[0]];
      if (!sub) continue;
      if (subFilter !== 'all' && sub.k !== subFilter) continue;
      if (mode === 'saved' && bookmarks[uid]) {
        out.push(uid);
      } else if (mode === 'mistakes' && attempts[uid]?.f === 'w') {
        out.push(uid);
      }
    }
    return out;
  }, [index, attempts, bookmarks, mode, subFilter]);

  const groups = useMemo(() => {
    const map = new Map<string, {key: string; title: string; meta: string; uids: string[]}>();
    for (const uid of matchingUids) {
      const m = index.qMeta[uid];
      if (!m) continue;
      const sub = index.subjects[m[0]];
      const ch = sub?.chs[m[1]];
      if (!sub || !ch) continue;

      if (groupBy === 'chapter') {
        const cur = map.get(ch.id) || {
          key: ch.id,
          title: ch.name,
          meta: sub.n,
          uids: [],
        };
        cur.uids.push(uid);
        map.set(ch.id, cur);
      } else {
        const yr = String(m[2] || 'Unknown');
        const cur = map.get(yr) || {
          key: yr,
          title: `JEE Main ${yr}`,
          meta: subFilter === 'all' ? 'All Subjects' : sub.n,
          uids: [],
        };
        cur.uids.push(uid);
        map.set(yr, cur);
      }
    }

    const list = Array.from(map.values());
    if (groupBy === 'year') {
      list.sort((a, b) => Number(b.key) - Number(a.key));
    } else {
      list.sort((a, b) => b.uids.length - a.uids.length);
    }
    return list;
  }, [matchingUids, index, groupBy, subFilter]);

  const isSaved = mode === 'saved';

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {isSaved ? 'Saved Questions' : 'Mistake Bank'}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {isSaved
              ? 'Questions you bookmarked for focused revision.'
              : 'Every question missed on your first attempt is collected here automatically.'}
          </p>
        </div>

        {matchingUids.length > 0 && (
          <button
            type="button"
            onClick={() =>
              onOpenUids(
                isSaved ? 'All Saved Questions' : 'All Mistakes',
                `${matchingUids.length} questions`,
                matchingUids,
              )
            }
            className="min-h-[42px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Revise All ({matchingUids.length})</span>
          </button>
        )}
      </div>

      {/* Filter & Grouping Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#11182B] border border-slate-200 dark:border-slate-800">
          {(
            [
              ['all', 'All'],
              ['ph', 'Physics'],
              ['ch', 'Chemistry'],
              ['ma', 'Maths'],
            ] as Array<['all' | SubjectKey, string]>
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSubFilter(k)}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                subFilter === k
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#11182B] border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setGroupBy('chapter')}
            className={`min-h-[34px] px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              groupBy === 'chapter'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            By Chapter
          </button>
          <button
            type="button"
            onClick={() => setGroupBy('year')}
            className={`min-h-[34px] px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              groupBy === 'year'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            By Year
          </button>
        </div>
      </div>

      {/* Empty or Group List */}
      {groups.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] p-12 text-center">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto mb-3">
            {isSaved ? <Bookmark className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
          </div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            {isSaved ? 'No saved questions yet' : 'No mistakes logged yet'}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
            {isSaved
              ? 'Tap the bookmark button while practicing any question to build your custom revision list.'
              : 'Start practicing chapters or take a timed mock test. Any missed question will appear here for targeted revision.'}
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
          {groups.map((g) => (
            <button
              key={g.key}
              type="button"
              onClick={() =>
                onOpenUids(
                  `${isSaved ? 'Saved' : 'Mistakes'} · ${g.title}`,
                  `${g.uids.length} questions · ${g.meta}`,
                  g.uids,
                )
              }
              className="w-full text-left px-4 sm:px-5 py-4 hover:bg-slate-50 dark:hover:bg-[#151E35] flex items-center justify-between gap-4 transition-colors"
            >
              <div className="min-w-0">
                <div className="text-[15px] font-semibold text-slate-900 dark:text-white truncate">
                  {g.title}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {g.meta} · {g.uids.length} {g.uids.length === 1 ? 'question' : 'questions'}
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
