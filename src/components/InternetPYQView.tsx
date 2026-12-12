import React, {useMemo, useState} from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  copyTextSafe,
  requestInAppWebSearch,
  requestTopicVisual,
} from '../lib/aiClient';
import {VISUAL_ASSETS} from '../lib/assets';
import {fetchChapter80PYQPack, type Chapter80FetchResult} from '../lib/chapter80Fetcher';
import {loadChapterQuestions} from '../lib/dataLoader';
import {getChapterTopics} from '../lib/questionClassifier';
import {speakTeacherText} from '../lib/voiceEngine';
import type {
  EnrichedQuestion,
  ModernPreferences,
  PYQIndex,
  SubjectKey,
  WebSource,
} from '../types';
import {AIMarkdown} from './AIMarkdown';
import {MathContent} from './MathContent';
import {SpecialAccessGate} from './SpecialAccessGate';

interface InternetPYQViewProps {
  index: PYQIndex;
  savedQuestions: EnrichedQuestion[];
  modernPrefs: ModernPreferences;
  specialAccessUnlocked: boolean;
  onUnlockSpecialAccess: () => void;
  onGoToSettings: () => void;
  onToggleVoice: () => void;
  onSaveQuestions: (next: EnrichedQuestion[]) => void;
  onPracticeQuestions: (questions: EnrichedQuestion[], title: string) => void;
  onShowToast: (message: string) => void;
}

export const InternetPYQView: React.FC<InternetPYQViewProps> = ({
  index,
  savedQuestions,
  modernPrefs,
  specialAccessUnlocked,
  onUnlockSpecialAccess,
  onGoToSettings,
  onToggleVoice,
  onSaveQuestions,
  onPracticeQuestions,
  onShowToast,
}) => {
  const [selectedSub, setSelectedSub] = useState<SubjectKey>('ph');
  const subjectObj = useMemo(
    () => index.subjects.find((s) => s.k === selectedSub) || index.subjects[0],
    [index.subjects, selectedSub],
  );
  const [selectedChId, setSelectedChId] = useState<string>(subjectObj?.chs[0]?.id || 'ph_0');
  const [packSize, setPackSize] = useState<20 | 40 | 80>(80);
  const [selectedYear, setSelectedYear] = useState<string>('2021-2026');
  const [topicFocus, setTopicFocus] = useState<string>('');
  const [includeLiveSync, setIncludeLiveSync] = useState<boolean>(false);
  const [launchingChId, setLaunchingChId] = useState<string | null>(null);

  // Chapter-Wise 80 PYQ Fetch state
  const [fetching, setFetching] = useState(false);
  const [fetchProgress, setFetchProgress] = useState<{
    status: string;
    loaded: number;
    target: number;
  } | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [lastPackMeta, setLastPackMeta] = useState<{
    chapterName: string;
    subName: string;
    result: Chapter80FetchResult;
  } | null>(null);
  const [previewLimit, setPreviewLimit] = useState<number>(12);

  // Topic Visual AI Lab (SVG Concept Map Generator)
  const [visualTopic, setVisualTopic] = useState<string>('');
  const [visualLoading, setVisualLoading] = useState(false);
  const [visualMarkdown, setVisualMarkdown] = useState<string | null>(null);
  const [visualError, setVisualError] = useState<string | null>(null);
  const [showVisualLock, setShowVisualLock] = useState(false);

  // In-App PYQ & NCERT Instant Search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMode, setSearchMode] = useState<'pyq_patterns' | 'web_verify' | 'ncert'>(
    'pyq_patterns',
  );
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<{
    markdown: string;
    sources: WebSource[];
    model: string;
  } | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [copiedSearch, setCopiedSearch] = useState(false);

  const voiceEnabled = modernPrefs.voiceEnabled ?? true;

  const selectedChapter = useMemo(() => {
    return subjectObj.chs.find((c) => c.id === selectedChId) || subjectObj.chs[0];
  }, [subjectObj, selectedChId]);

  const chapterTopics = useMemo(() => {
    if (!selectedChapter) return [];
    return getChapterTopics(selectedChapter.id, selectedChapter.name, selectedSub).filter(
      (t) => t.id !== 'all',
    );
  }, [selectedChapter, selectedSub]);

  const handleSubjectChange = (sub: SubjectKey) => {
    setSelectedSub(sub);
    const nextSub = index.subjects.find((s) => s.k === sub);
    if (nextSub?.chs[0]) {
      setSelectedChId(nextSub.chs[0].id);
    }
    setVisualTopic('');
  };

  const handleFetchChapter80Pack = async (
    overrideCh?: {id: string; name: string},
    overrideCount?: 20 | 40 | 80,
  ) => {
    const chId = overrideCh?.id || selectedChapter?.id;
    const chName = overrideCh?.name || selectedChapter?.name;
    const target = overrideCount || packSize;
    if (!chId || !chName || fetching) return;

    setFetching(true);
    setFetchError(null);
    setPreviewLimit(12);
    setFetchProgress({status: `Starting ${target}-PYQ fetch for ${chName}...`, loaded: 0, target});

    try {
      const result = await fetchChapter80PYQPack({
        index,
        subKey: selectedSub,
        subName: subjectObj.n,
        chId,
        chapterName: chName,
        targetCount: target,
        yearFilter: selectedYear,
        topicFocus,
        includeLiveSync,
        onProgress: (status, loaded, t) => setFetchProgress({status, loaded, target: t}),
      });

      if (result.questions.length === 0) {
        throw new Error('Could not load chapter PYQs. Please try again.');
      }

      onSaveQuestions(result.questions.slice(0, 200));
      setLastPackMeta({chapterName: chName, subName: subjectObj.n, result});
      onShowToast(`${result.totalCount} JEE Main PYQs fetched for ${chName}`);
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Unable to fetch chapter PYQs right now.');
    } finally {
      setFetching(false);
    }
  };

  const handleExportPackJson = () => {
    if (savedQuestions.length === 0) return;
    const chSlug = (lastPackMeta?.chapterName || selectedChapter?.name || 'chapter')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const payload = {
      app: 'JEE CRUSH 2.0',
      exportedAt: new Date().toISOString(),
      subject: lastPackMeta?.subName || subjectObj.n,
      chapter: lastPackMeta?.chapterName || selectedChapter?.name || '',
      count: savedQuestions.length,
      questions: savedQuestions.map((q) => ({
        id: q.i,
        subject: q.subName,
        chapter: q.chName,
        year: q.y,
        paper: q.p,
        type: q.t === 1 ? 'numerical' : 'mcq',
        questionHtml: q.q,
        options: q.o,
        answerKey: q.k,
        solutionHtml: q.s,
        difficulty: q.d,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `jeecrush-${chSlug}-${savedQuestions.length}-pyqs.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    onShowToast(`Exported ${savedQuestions.length} PYQs as JSON`);
  };

  const handleLaunchBuiltInChapter = async (chId: string, chName: string) => {
    setLaunchingChId(chId);
    try {
      const qs = await loadChapterQuestions(index, chId);
      if (qs.length === 0) {
        onShowToast('No questions found in this chapter');
        return;
      }
      onPracticeQuestions(qs, `${chName} · Full PYQ Archive (${qs.length} Qs)`);
    } catch {
      onShowToast('Could not open chapter archive');
    } finally {
      setLaunchingChId(null);
    }
  };

  const handleGenerateTopicVisual = async (forceUnlocked = false) => {
    if (!selectedChapter || visualLoading) return;
    if (!specialAccessUnlocked && !forceUnlocked) {
      setShowVisualLock(true);
      return;
    }
    setShowVisualLock(false);
    setVisualLoading(true);
    setVisualError(null);
    try {
      const topicName = visualTopic || chapterTopics[0]?.label || selectedChapter.name;
      const res = await requestTopicVisual({
        subject: subjectObj.n,
        chapter: selectedChapter.name,
        topic: topicName,
      });
      setVisualMarkdown(res.markdown);
      if (voiceEnabled) {
        speakTeacherText(res.markdown, {
          id: `vis_${selectedChapter.id}_${Date.now()}`,
          teacherId: selectedSub === 'ph' ? 'physics' : selectedSub === 'ch' ? 'chemistry' : 'maths',
        });
      }
    } catch (err) {
      setVisualError(err instanceof Error ? err.message : 'Could not generate topic visual.');
    } finally {
      setVisualLoading(false);
    }
  };

  const handleInAppSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = searchQuery.trim();
    if (!q || searching) return;

    if (modernPrefs.autoCopyOnSearch) {
      const ok = await copyTextSafe(q);
      if (ok) {
        setCopiedSearch(true);
        setTimeout(() => setCopiedSearch(false), 1800);
        onShowToast('Search query auto-copied to clipboard');
      }
    }

    setSearching(true);
    setSearchError(null);
    try {
      const res = await requestInAppWebSearch({
        query: q,
        subject: subjectObj.n,
        chapter: selectedChapter?.name || '',
        mode: searchMode,
      });
      setSearchResult(res);
      if (voiceEnabled) {
        speakTeacherText(res.markdown, {id: `search_${Date.now()}`, teacherId: 'tom'});
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'In-app search failed. Please retry.');
    } finally {
      setSearching(false);
    }
  };

  const handleRemoveSaved = (uid: string) => {
    onSaveQuestions(savedQuestions.filter((q) => q.i !== uid));
  };

  const handleClearSaved = () => {
    onSaveQuestions([]);
    setLastPackMeta(null);
    onShowToast('Cleared fetched chapter PYQ pack');
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Crisp Hero Header */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-[#070B14] text-white shadow-lg">
        <img
          src={VISUAL_ASSETS.topicVisualLab}
          alt="Chapter-Wise 80 PYQ Fetch and Visual AI Lab"
          className="w-full h-44 sm:h-52 object-cover object-center opacity-50"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#070B14]/95 via-[#0F1F42]/85 to-[#070B14]/55" />
        <div className="absolute inset-0 p-5 sm:p-7 flex flex-col justify-end">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-sky-300">
            <Layers className="w-3.5 h-3.5" />
            <span>4,294+ Real JEE Main PYQs (2019–2026) · All 78 Chapters</span>
          </div>
          <h2 className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
            Chapter-Wise 80-PYQ Fetch &amp; Visual Lab
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-slate-200/90 max-w-2xl">
            Pick any Physics, Chemistry, or Mathematics chapter and instantly fetch up to 80
            verified JEE Main PYQs with official answer keys, live shift sync, and one-tap Practice
            Mode (+4/−1).
          </p>
        </div>
      </section>

      {/* PRIMARY FEATURE: Chapter-Wise 80-PYQ Fetch Engine */}
      <section
        data-testid="chapter-80-pyq-fetcher"
        className="rounded-3xl bg-white dark:bg-[#0F172A] border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Download className="w-4 h-4 text-blue-600 dark:text-sky-400" />
              Chapter-Wise 80 PYQ Fetch
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Combines pre-downloaded chapter PYQs + fresh 2021–2026 shifts to deliver a complete
              80-question practice deck for any chapter
            </p>
          </div>

          {/* Subject Tabs */}
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 self-start">
            {index.subjects.map((sub) => (
              <button
                key={sub.k}
                type="button"
                onClick={() => handleSubjectChange(sub.k)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  selectedSub === sub.k
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {sub.short} ({sub.total})
              </button>
            ))}
          </div>
        </div>

        {/* Fetch Controls Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              Select Chapter ({subjectObj.chs.length} chapters)
            </label>
            <select
              value={selectedChapter?.id || ''}
              onChange={(e) => {
                setSelectedChId(e.target.value);
                setVisualTopic('');
              }}
              aria-label="Chapter for 80 PYQ Fetch"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white"
            >
              {subjectObj.chs.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.name} ({ch.count} archive PYQs)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              Pack Size
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 min-h-[44px]">
              {([20, 40, 80] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  data-testid={`pack-size-${sz}`}
                  onClick={() => setPackSize(sz)}
                  className={`rounded-lg text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                    packSize === sz
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {sz} Qs
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              Year Focus
            </label>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              aria-label="Year focus"
              className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white"
            >
              <option value="2021-2026">2021–2026 Latest Shifts</option>
              <option value="all">All Years (2019–2026)</option>
              <option value="2024-2026">2024–2026 Recent</option>
              <option value="2026">2026 Priority</option>
              <option value="2025">2025 Priority</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-center">
          <input
            type="text"
            value={topicFocus}
            onChange={(e) => setTopicFocus(e.target.value)}
            placeholder="Optional topic priority (e.g. Kirchhoff, Gauss Law, Aldol, Maxima)..."
            className="w-full min-h-[42px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
          />
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer select-none px-2">
            <input
              type="checkbox"
              checked={includeLiveSync}
              onChange={(e) => setIncludeLiveSync(e.target.checked)}
              className="w-4 h-4 accent-blue-600 rounded"
            />
            <span>Include live fresh shift sync</span>
          </label>
        </div>

        {/* Action Row */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-testid="fetch-80-pyq-btn"
            onClick={() => void handleFetchChapter80Pack()}
            disabled={fetching}
            className="min-h-[44px] px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold inline-flex items-center gap-2 shadow-sm disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            {fetching ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Fetching {packSize} PYQs...
              </>
            ) : (
              <>
                <Zap className="w-4 h-4 text-amber-300" />
                Fetch {packSize} Chapter PYQs ({selectedChapter?.name})
              </>
            )}
          </button>

          {savedQuestions.length > 0 && (
            <>
              <button
                type="button"
                data-testid="solve-80-pack-btn"
                onClick={() =>
                  onPracticeQuestions(
                    savedQuestions,
                    `${lastPackMeta?.chapterName || selectedChapter?.name || 'Chapter'} · ${savedQuestions.length}-PYQ Pack`,
                  )
                }
                className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Play className="w-4 h-4 fill-current" />
                Solve All {savedQuestions.length} PYQs Now
              </button>
              <button
                type="button"
                data-testid="export-80-pack-btn"
                onClick={handleExportPackJson}
                className="min-h-[44px] px-4 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/30 hover:bg-blue-100 dark:hover:bg-blue-950/60 text-blue-800 dark:text-sky-300 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={handleClearSaved}
                className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-rose-600 hover:border-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            </>
          )}
        </div>

        {/* Live Fetch Progress Bar */}
        {fetching && fetchProgress && (
          <div className="rounded-2xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-blue-800 dark:text-sky-300">
              <span>{fetchProgress.status}</span>
              <span className="font-mono tabular-nums">
                {fetchProgress.loaded}/{fetchProgress.target}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-blue-200/70 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-blue-600 transition-all duration-300"
                style={{
                  width: `${Math.min(100, Math.max(12, Math.round((100 * fetchProgress.loaded) / Math.max(1, fetchProgress.target))))}%`,
                }}
              />
            </div>
          </div>
        )}

        {fetchError && (
          <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{fetchError}</p>
        )}

        {/* Fetched Pack Summary & Preview Grid */}
        {savedQuestions.length > 0 && (
          <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div
              data-testid="fetched-80-pack-summary"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-900/60 px-4 py-3"
            >
              <div className="space-y-0.5">
                <div className="text-sm font-display font-bold text-emerald-900 dark:text-emerald-200">
                  {savedQuestions.length} PYQs Ready ·{' '}
                  {lastPackMeta?.chapterName || selectedChapter?.name}
                </div>
                <div className="text-xs text-emerald-700 dark:text-emerald-300/90 tabular-nums">
                  {lastPackMeta
                    ? `${lastPackMeta.result.chapterDirectCount} direct chapter PYQs · ${lastPackMeta.result.liveFetchedCount} live synced · ${lastPackMeta.result.relatedFillCount} sibling high-yield PYQs`
                    : `${savedQuestions.length} verified JEE Main PYQs loaded for practice`}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onPracticeQuestions(
                    savedQuestions,
                    `${lastPackMeta?.chapterName || selectedChapter?.name || 'Chapter'} · ${savedQuestions.length}-PYQ Pack`,
                  )
                }
                className="min-h-[38px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Start Practice Session
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {savedQuestions.slice(0, previewLimit).map((q, idx) => (
                <div
                  key={q.i}
                  className="rounded-2xl border border-slate-200/90 dark:border-slate-800 p-4 bg-slate-50/60 dark:bg-slate-900/50 flex flex-col justify-between gap-3 hover:border-blue-400 transition-colors"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-blue-700 dark:text-sky-300 truncate">
                        Q{idx + 1} · {q.chName}
                      </span>
                      <span className="font-mono tabular-nums shrink-0">
                        {q.p || `JEE Main ${q.y}`}
                      </span>
                    </div>
                    <div className="text-xs sm:text-[13px] text-slate-800 dark:text-slate-200 line-clamp-3 leading-relaxed">
                      <MathContent html={q.q} compact />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {q.t === 1 ? 'Numerical' : 'MCQ'} · Verified Key
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onPracticeQuestions(
                            savedQuestions.slice(idx),
                            `${lastPackMeta?.chapterName || q.chName} · Q${idx + 1}+`,
                          )
                        }
                        className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        Solve →
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveSaved(q.i)}
                        aria-label="Remove question from pack"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {savedQuestions.length > previewLimit && (
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => setPreviewLimit((n) => Math.min(savedQuestions.length, n + 20))}
                  className="min-h-[40px] px-5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-blue-500 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Show More ({previewLimit} of {savedQuestions.length} shown)
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* AI Topic & Chapter Visual Lab */}
      <section className="rounded-3xl bg-white dark:bg-[#0F172A] border border-slate-200/90 dark:border-slate-800 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-blue-600 dark:text-sky-400" />
              AI Topic &amp; Chapter Visual Lab
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Generate clean SVG Physics, Chemistry, and Maths concept diagrams + formula cheat-sheets
            </p>
          </div>
          <span className="text-xs font-semibold text-blue-700 dark:text-sky-300">
            {subjectObj.n} · {selectedChapter?.name}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <select
            value={visualTopic}
            onChange={(e) => setVisualTopic(e.target.value)}
            aria-label="Visual lab sub-topic"
            className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white"
          >
            <option value="">All Core Concepts ({selectedChapter?.name})</option>
            {chapterTopics.map((t) => (
              <option key={t.id} value={t.label}>
                {t.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={visualLoading}
            onClick={() => void handleGenerateTopicVisual()}
            className="min-h-[42px] px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-55 cursor-pointer"
          >
            {visualLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Drawing Concept Diagram...
              </>
            ) : specialAccessUnlocked ? (
              <>
                <Sparkles className="w-4 h-4 text-amber-300" />
                Generate Topic Visual Diagram
              </>
            ) : (
              <>
                <Lock className="w-4 h-4 text-amber-300" />
                Generate Topic Visual (Special Access)
              </>
            )}
          </button>
        </div>

        {showVisualLock && !specialAccessUnlocked && (
          <SpecialAccessGate
            compact
            title="AI Topic Visual Diagram Generator — Special Access"
            description="Unlock custom SVG topic diagrams, visual cheat-sheets, and voice breakdowns using your Special Access code. Chapter-wise 80-PYQ Fetch remains completely open."
            onUnlocked={() => {
              onUnlockSpecialAccess();
              setShowVisualLock(false);
              void handleGenerateTopicVisual(true);
            }}
            onGoToSettings={onGoToSettings}
          />
        )}

        {visualError && (
          <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{visualError}</p>
        )}

        {visualMarkdown && (
          <div className="rounded-2xl border border-blue-200 dark:border-blue-800/60 bg-slate-50 dark:bg-[#0B1222] p-4 sm:p-5">
            <AIMarkdown
              content={visualMarkdown}
              showVoiceControls
              voiceEnabled={voiceEnabled}
              onToggleVoice={onToggleVoice}
              teacherId={
                selectedSub === 'ph' ? 'physics' : selectedSub === 'ch' ? 'chemistry' : 'maths'
              }
            />
          </div>
        )}
      </section>

      {/* Instant All-78-Chapters Quick 80-PYQ Launch Grid */}
      <section className="rounded-3xl bg-white dark:bg-[#0F172A] border border-slate-200/90 dark:border-slate-800 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              All {subjectObj.n} Chapters ({subjectObj.total.toLocaleString()} Archive PYQs)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tap Solve for instant offline archive practice or 80-Pack to fetch a full 80-PYQ
              chapter bundle
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[380px] overflow-y-auto pr-1">
          {subjectObj.chs.map((ch) => {
            const busy = launchingChId === ch.id;
            return (
              <div
                key={ch.id}
                className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 hover:border-blue-500 p-3.5 transition-all flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                    {ch.name}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    {ch.count} archive PYQs · 80-pack ready
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={fetching}
                    onClick={() => {
                      setSelectedChId(ch.id);
                      setPackSize(80);
                      void handleFetchChapter80Pack({id: ch.id, name: ch.name}, 80);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-sky-300 hover:bg-blue-600 hover:text-white text-[11px] font-bold transition-colors cursor-pointer"
                  >
                    80 Qs
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleLaunchBuiltInChapter(ch.id, ch.name)}
                    className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold transition-colors cursor-pointer"
                  >
                    {busy ? '...' : 'Solve'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* In-App PYQ & NCERT Instant Search */}
      <section className="rounded-3xl bg-white dark:bg-[#0F172A] border border-slate-200/90 dark:border-slate-800 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Search className="w-4 h-4 text-blue-600 dark:text-sky-400" />
              In-App JEE Main PYQ &amp; NCERT Search
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Stays 100% inside the app · Includes voice narration &amp; auto-copy
            </p>
          </div>
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl">
            {(
              [
                ['pyq_patterns', 'PYQ Archive'],
                ['web_verify', 'Web Verify'],
                ['ncert', 'NCERT'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSearchMode(id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  searchMode === id
                    ? 'bg-white dark:bg-slate-700 text-blue-700 dark:text-sky-200 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleInAppSearch} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Paste or type any JEE Main PYQ, shift question, formula, or NCERT topic..."
            className="flex-1 min-h-[44px] px-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600/35"
          />
          <button
            type="submit"
            disabled={searching || !searchQuery.trim()}
            className="min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 transition-colors shrink-0 cursor-pointer"
          >
            {searching ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Searching...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                Search In-App
              </>
            )}
          </button>
        </form>

        {copiedSearch && (
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <Check className="w-3.5 h-3.5" />
            Query auto-copied to clipboard
          </div>
        )}

        {searchError && (
          <div className="rounded-2xl border border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/30 p-3.5 flex items-center justify-between gap-3">
            <p className="text-xs text-rose-700 dark:text-rose-300">{searchError}</p>
            <button
              type="button"
              onClick={() => void handleInAppSearch()}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
          </div>
        )}

        {searchResult && (
          <div className="rounded-2xl border border-blue-200/80 dark:border-blue-800/60 bg-blue-50/40 dark:bg-blue-950/20 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-sky-300">
                In-App Verified Answer
              </span>
              <button
                type="button"
                onClick={async () => {
                  await copyTextSafe(searchResult.markdown);
                  onShowToast('Answer copied to clipboard');
                }}
                className="text-xs font-semibold text-blue-700 dark:text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy Answer
              </button>
            </div>
            <AIMarkdown
              content={searchResult.markdown}
              sources={searchResult.sources}
              showVoiceControls
              voiceEnabled={voiceEnabled}
              onToggleVoice={onToggleVoice}
              teacherId="tom"
            />
          </div>
        )}
      </section>
    </div>
  );
};
