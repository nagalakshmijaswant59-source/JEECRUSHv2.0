import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Flag,
  Grid2x2,
  Layers,
  Loader2,
  Lock,
  PenTool,
  Play,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Timer,
  X,
} from 'lucide-react';
import {requestAISolution, requestExamPrepKaroMockPaper} from '../lib/aiClient';
import {VISUAL_ASSETS} from '../lib/assets';
import {loadQuestionsByUids} from '../lib/dataLoader';
import {
  EXAMPREPKARO_NON_PYQ_BANK,
  EXAMPREPKARO_PORTAL_URL,
  selectExamPrepKaroQuestions,
} from '../lib/examPrepKaroBank';
import {
  BANK_MODE_META,
  classifyQuestionTopic,
  isMetaImportantModelCandidate,
  isOrdinary2021To2026,
} from '../lib/questionClassifier';
import {DIFF_LABELS, formatShift, formatTimer, judgeAnswer} from '../lib/richMath';
import type {
  AIHistoryEntry,
  AIServiceSettings,
  AttemptRecord,
  BankMode,
  DifficultyCode,
  EnrichedQuestion,
  MockHistoryEntry,
  MockTestConfig,
  PYQIndex,
  SubjectKey,
  WebSource,
} from '../types';
import {AIMarkdown} from './AIMarkdown';
import {MathContent} from './MathContent';
import {ScratchpadDrawer} from './ScratchpadDrawer';
import {SpecialAccessGate} from './SpecialAccessGate';
import {VisualBanner} from './VisualBanner';

interface MockTestViewProps {
  index: PYQIndex;
  attempts: Record<string, AttemptRecord>;
  history: MockHistoryEntry[];
  top1500Uids: Set<string>;
  aiSettings: AIServiceSettings;
  voiceEnabled: boolean;
  specialAccessUnlocked: boolean;
  onUnlockSpecialAccess: () => void;
  onGoToSettings: () => void;
  onToggleVoice: () => void;
  onCompleteMock: (
    entry: MockHistoryEntry,
    attemptBatch: Array<{q: EnrichedQuestion; response: string; ok: boolean; sec: number}>,
  ) => void;
  onRecordAIHistory: (entry: Omit<AIHistoryEntry, 'id' | 'createdAt'>) => void;
  onActiveChange: (active: boolean) => void;
}

const LETTERS = ['A', 'B', 'C', 'D'];

interface ExamCountdownChipProps {
  initialSec: number;
  examRunId: number;
  remainingRef: React.MutableRefObject<number>;
  onTimeUp: () => void;
}

const ExamCountdownChip = React.memo(function ExamCountdownChip({
  initialSec,
  examRunId,
  remainingRef,
  onTimeUp,
}: ExamCountdownChipProps) {
  const [sec, setSec] = useState(initialSec);
  const firedRef = useRef(false);
  const onTimeUpRef = useRef(onTimeUp);
  onTimeUpRef.current = onTimeUp;

  useEffect(() => {
    remainingRef.current = initialSec;
    setSec(initialSec);
    firedRef.current = false;
  }, [initialSec, examRunId, remainingRef]);

  useEffect(() => {
    const handle = window.setInterval(() => {
      const next = Math.max(0, remainingRef.current - 1);
      remainingRef.current = next;
      setSec(next);
      if (next === 0 && !firedRef.current) {
        firedRef.current = true;
        window.clearInterval(handle);
        onTimeUpRef.current();
      }
    }, 1000);
    return () => window.clearInterval(handle);
  }, [examRunId, remainingRef]);

  const lowTime = sec < 300;
  return (
    <div
      className={`min-h-[38px] px-3 rounded-xl border font-mono text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 tabular-nums ${
        lowTime
          ? 'border-rose-400 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400'
          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#151E35] text-slate-900 dark:text-white'
      }`}
    >
      <Clock className="w-3.5 h-3.5" />
      <span>{formatTimer(sec)}</span>
    </div>
  );
});

export const MockTestView: React.FC<MockTestViewProps> = ({
  index,
  attempts,
  history,
  top1500Uids,
  aiSettings,
  voiceEnabled,
  specialAccessUnlocked,
  onUnlockSpecialAccess,
  onGoToSettings,
  onToggleVoice,
  onCompleteMock,
  onRecordAIHistory,
  onActiveChange,
}) => {
  const [phase, setPhase] = useState<'builder' | 'exam' | 'result' | 'review'>('builder');
  const [chapterSubject, setChapterSubject] = useState<SubjectKey>('ph');
  const [chapterSearch, setChapterSearch] = useState('');

  const defaultChapterId = index.subjects[0]?.chs[0]?.id || 'ph_0';
  const [config, setConfig] = useState<MockTestConfig>({
    mode: 'examprepkaro',
    subjects: ['ph', 'ch', 'ma'],
    chapterIds: [defaultChapterId],
    bankMode: 'all',
    count: 15,
    durationMin: 35,
    difficulty: 'all',
    unattemptedOnly: false,
  });

  // ExamPrepKaro NTA (Mock Test ONLY · All 3 Subjects · Strictly Non-PYQ Questions)
  const [epkSubjects, setEpkSubjects] = useState<SubjectKey[]>(['ph', 'ch', 'ma']);
  const [epkCount, setEpkCount] = useState<number>(15);
  const [epkDurationMin, setEpkDurationMin] = useState<number>(35);
  const [epkGeneratingAI, setEpkGeneratingAI] = useState(false);
  const [showEpkAiLock, setShowEpkAiLock] = useState(false);

  const [loadingExam, setLoadingExam] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Active exam state
  const [examQuestions, setExamQuestions] = useState<EnrichedQuestion[]>([]);
  const [examTitle, setExamTitle] = useState('JEE Main CBT Mock');
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [marked, setMarked] = useState<Record<string, boolean>>({});
  const remainingSecRef = useRef(2400);
  const [examRunId, setExamRunId] = useState(0);
  const [finalSpentSec, setFinalSpentSec] = useState(1);
  const [totalSec, setTotalSec] = useState(2400);
  const [showPalette, setShowPalette] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [showScratchpad, setShowScratchpad] = useState(false);
  const [reviewIdx, setReviewIdx] = useState(0);

  // Review AI solution state
  const [reviewAiMap, setReviewAiMap] = useState<
    Record<string, {markdown: string; sources: WebSource[]}>
  >({});
  const [reviewAiLoading, setReviewAiLoading] = useState(false);
  const [reviewAiError, setReviewAiError] = useState<string | null>(null);
  const [showReviewLock, setShowReviewLock] = useState(false);

  useEffect(() => {
    onActiveChange(phase === 'exam');
    return () => onActiveChange(false);
  }, [phase, onActiveChange]);

  const activeSubjectObj = useMemo(
    () => index.subjects.find((s) => s.k === chapterSubject) || index.subjects[0],
    [index, chapterSubject],
  );

  const visibleChapters = useMemo(() => {
    const q = chapterSearch.trim().toLowerCase();
    return activeSubjectObj.chs.filter((c) => !q || c.name.toLowerCase().includes(q));
  }, [activeSubjectObj, chapterSearch]);

  const matchesBankMode = useMemo(() => {
    return (uid: string, mode: BankMode | 'all'): boolean => {
      if (mode === 'all') return true;
      if (mode === 'top1500') return top1500Uids.has(uid);
      if (mode === 'ordinary2021_2026') {
        const meta = index.qMeta[uid];
        return meta ? isOrdinary2021To2026(meta[2]) : false;
      }
      return isMetaImportantModelCandidate(uid, index);
    };
  }, [index, top1500Uids]);

  const availablePool = useMemo(() => {
    if (config.mode === 'examprepkaro') return [];
    const uids: string[] = [];
    if (config.mode === 'chapter') {
      const chSet = new Set(config.chapterIds);
      for (const s of index.subjects) {
        for (const ch of s.chs) {
          if (!chSet.has(ch.id)) continue;
          for (const uid of ch.uids) {
            const meta = index.qMeta[uid];
            if (!meta) continue;
            if (!matchesBankMode(uid, config.bankMode)) continue;
            if (config.difficulty !== 'all' && meta[3] !== config.difficulty) continue;
            if (config.unattemptedOnly && attempts[uid]) continue;
            uids.push(uid);
          }
        }
      }
      return uids;
    }

    const subSet = new Set(config.subjects);
    for (const [uid, meta] of Object.entries(index.qMeta)) {
      const sub = index.subjects[meta[0]];
      if (!sub || !subSet.has(sub.k)) continue;
      if (!matchesBankMode(uid, config.bankMode)) continue;
      if (config.difficulty !== 'all' && meta[3] !== config.difficulty) continue;
      if (config.unattemptedOnly && attempts[uid]) continue;
      uids.push(uid);
    }
    return uids;
  }, [index, config, attempts, matchesBankMode]);

  const epkAvailableCount = useMemo(() => {
    return EXAMPREPKARO_NON_PYQ_BANK.filter((q) => epkSubjects.includes(q.subKey)).length;
  }, [epkSubjects]);

  // Countdown timer is isolated inside <ExamCountdownChip /> to prevent 1-second full-tree re-renders

  const switchMode = (mode: 'chapter' | 'full' | 'examprepkaro') => {
    setErrorMsg(null);
    setShowEpkAiLock(false);
    if (mode === 'chapter') {
      setConfig((prev) => ({
        ...prev,
        mode: 'chapter',
        count: 20,
        durationMin: 40,
        chapterIds: prev.chapterIds.length > 0 ? prev.chapterIds : [defaultChapterId],
      }));
    } else if (mode === 'full') {
      setConfig((prev) => ({
        ...prev,
        mode: 'full',
        count: 30,
        durationMin: 75,
      }));
    } else {
      setConfig((prev) => ({
        ...prev,
        mode: 'examprepkaro',
      }));
    }
  };

  const toggleSubject = (k: SubjectKey) => {
    setConfig((prev) => {
      const has = prev.subjects.includes(k);
      if (has && prev.subjects.length === 1) return prev;
      return {
        ...prev,
        subjects: has ? prev.subjects.filter((x) => x !== k) : [...prev.subjects, k],
      };
    });
  };

  const toggleEpkSubject = (k: SubjectKey) => {
    setEpkSubjects((prev) => {
      const has = prev.includes(k);
      if (has && prev.length === 1) return prev;
      return has ? prev.filter((x) => x !== k) : [...prev, k];
    });
  };

  const toggleChapter = (chId: string) => {
    setConfig((prev) => {
      const has = prev.chapterIds.includes(chId);
      return {
        ...prev,
        chapterIds: has
          ? prev.chapterIds.filter((id) => id !== chId)
          : [...prev.chapterIds, chId],
      };
    });
  };

  const launchExamPaper = (loaded: EnrichedQuestion[], title: string, durationMinutes: number) => {
    const secs = durationMinutes * 60;
    setExamTitle(title);
    setExamQuestions(loaded);
    setAnswers({});
    setMarked({});
    setReviewAiMap({});
    setReviewAiError(null);
    setShowReviewLock(false);
    setCurrentIdx(0);
    setTotalSec(secs);
    remainingSecRef.current = secs;
    setExamRunId((r) => r + 1);
    setFinalSpentSec(1);
    setShowSubmitModal(false);
    setShowPalette(false);
    setShowScratchpad(false);
    setPhase('exam');
    window.scrollTo({top: 0});
  };

  const startExamPrepKaroBuiltIn = () => {
    const chosen = selectExamPrepKaroQuestions(epkSubjects, epkCount);
    if (chosen.length === 0) {
      setErrorMsg('Select at least one subject for ExamPrepKaro Non-PYQ Mock.');
      return;
    }
    const subLabel =
      epkSubjects.length === 3
        ? 'Full PCM'
        : epkSubjects
            .map((k) => (k === 'ph' ? 'Physics' : k === 'ch' ? 'Chemistry' : 'Maths'))
            .join(' + ');
    launchExamPaper(
      chosen,
      `ExamPrepKaro NTA Non-PYQ · ${subLabel} (${chosen.length} Qs)`,
      epkDurationMin,
    );
  };

  const startExamPrepKaroFreshAI = async (forceUnlocked = false) => {
    if (!specialAccessUnlocked && !forceUnlocked) {
      setShowEpkAiLock(true);
      return;
    }
    setShowEpkAiLock(false);
    setErrorMsg(null);
    setEpkGeneratingAI(true);
    try {
      const reqCount = Math.min(12, Math.max(6, epkCount));
      const res = await requestExamPrepKaroMockPaper({
        subjects: epkSubjects,
        count: reqCount,
      });
      if (res.questions.length === 0) {
        throw new Error('Could not generate fresh Non-PYQ paper right now.');
      }
      const subLabel =
        epkSubjects.length === 3
          ? 'Full PCM'
          : epkSubjects
              .map((k) => (k === 'ph' ? 'Physics' : k === 'ch' ? 'Chemistry' : 'Maths'))
              .join(' + ');
      launchExamPaper(
        res.questions,
        `ExamPrepKaro NTA Fresh AI Non-PYQ · ${subLabel} (${res.questions.length} Qs)`,
        Math.max(20, Math.round(res.questions.length * 2.4)),
      );
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Fresh ExamPrepKaro paper generation failed.');
    } finally {
      setEpkGeneratingAI(false);
    }
  };

  const startMock = async () => {
    if (config.mode === 'chapter' && config.chapterIds.length === 0) {
      setErrorMsg('Select at least 1 chapter for your chapter-wise mock test.');
      return;
    }
    if (availablePool.length === 0) {
      setErrorMsg('No questions available for these settings. Try broadening filters.');
      return;
    }
    setErrorMsg(null);
    setLoadingExam(true);
    try {
      const shuffle = (arr: string[]) => {
        const copy = arr.slice();
        for (let i = copy.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
      };

      const target = Math.min(config.count, availablePool.length);
      let chosen: string[] = [];

      if (config.mode === 'chapter') {
        chosen = shuffle(availablePool).slice(0, target);
      } else {
        const bySub = new Map<SubjectKey, string[]>();
        for (const s of config.subjects) bySub.set(s, []);
        for (const uid of availablePool) {
          const sub = index.subjects[index.qMeta[uid][0]].k;
          bySub.get(sub)?.push(uid);
        }
        const perSub = Math.floor(target / config.subjects.length);
        const leftovers: string[] = [];
        for (const s of config.subjects) {
          const sh = shuffle(bySub.get(s) || []);
          chosen.push(...sh.slice(0, perSub));
          leftovers.push(...sh.slice(perSub));
        }
        if (chosen.length < target) {
          chosen.push(...shuffle(leftovers).slice(0, target - chosen.length));
        }
      }

      const loaded = await loadQuestionsByUids(index, chosen);
      const order: Record<SubjectKey, number> = {ph: 0, ch: 1, ma: 2};
      loaded.sort((a, b) => order[a.subKey] - order[b.subKey]);

      let label = '';
      if (config.mode === 'chapter') {
        const chNames = index.subjects
          .flatMap((s) => s.chs)
          .filter((c) => config.chapterIds.includes(c.id))
          .map((c) => c.name);
        label =
          chNames.length === 1
            ? `${chNames[0]} Chapter Mock (${loaded.length} Qs)`
            : `${chNames.length} Chapters JEE Main Mock (${loaded.length} Qs)`;
      } else {
        label =
          config.subjects.length === 3
            ? `Full PCM CBT Mock (${loaded.length} Qs)`
            : `${config.subjects
                .map((k) => index.subjects.find((s) => s.k === k)?.short)
                .join(' + ')} Mock (${loaded.length} Qs)`;
      }

      launchExamPaper(loaded, label, config.durationMin);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Failed to load mock test questions.');
    } finally {
      setLoadingExam(false);
    }
  };

  const evaluateExam = () => {
    let score = 0;
    let maxScore = 0;
    let correct = 0;
    let wrong = 0;
    let unattempted = 0;
    const bySub: Record<
      SubjectKey,
      {name: string; score: number; maxScore: number; correct: number; wrong: number; total: number}
    > = {
      ph: {name: 'Physics', score: 0, maxScore: 0, correct: 0, wrong: 0, total: 0},
      ch: {name: 'Chemistry', score: 0, maxScore: 0, correct: 0, wrong: 0, total: 0},
      ma: {name: 'Mathematics', score: 0, maxScore: 0, correct: 0, wrong: 0, total: 0},
    };
    const batch: Array<{q: EnrichedQuestion; response: string; ok: boolean; sec: number}> = [];
    const avgSec = Math.max(
      1,
      Math.round((totalSec - remainingSecRef.current) / Math.max(1, Object.keys(answers).length)),
    );

    for (const q of examQuestions) {
      const plus = q.m[0] || 4;
      const minus = q.m[1] > 0 ? q.m[1] : 1;
      maxScore += plus;
      bySub[q.subKey].maxScore += plus;
      bySub[q.subKey].total++;

      const ans = answers[q.i];
      if (ans === undefined || ans.trim() === '') {
        unattempted++;
        continue;
      }
      const verdict = judgeAnswer(q, ans);
      if (verdict?.ok) {
        score += plus;
        correct++;
        bySub[q.subKey].score += plus;
        bySub[q.subKey].correct++;
        batch.push({q, response: ans, ok: true, sec: avgSec});
      } else {
        score -= minus;
        wrong++;
        bySub[q.subKey].score -= minus;
        bySub[q.subKey].wrong++;
        batch.push({q, response: ans, ok: false, sec: avgSec});
      }
    }

    return {score, maxScore, correct, wrong, unattempted, bySub, batch};
  };

  const finalizeExam = () => {
    const res = evaluateExam();
    const spentNow = Math.max(1, totalSec - remainingSecRef.current);
    setFinalSpentSec(spentNow);
    const entry: MockHistoryEntry = {
      id: `mock-${Date.now()}`,
      date: Date.now(),
      title: examTitle,
      score: res.score,
      maxScore: res.maxScore,
      correct: res.correct,
      wrong: res.wrong,
      unattempted: res.unattempted,
      total: examQuestions.length,
      durationSec: totalSec,
      spentSec: spentNow,
    };
    onCompleteMock(entry, res.batch);
    setShowSubmitModal(false);
    setPhase('result');
    window.scrollTo({top: 0});
  };

  const handleReviewAISolve = async (rq: EnrichedQuestion, forceUnlocked = false) => {
    if (reviewAiLoading) return;
    if (!specialAccessUnlocked && !forceUnlocked) {
      setShowReviewLock(true);
      return;
    }
    setShowReviewLock(false);
    setReviewAiLoading(true);
    setReviewAiError(null);
    try {
      const topic = classifyQuestionTopic(rq);
      const res = await requestAISolution({
        question: rq,
        topicLabel: topic.label,
        settings: aiSettings,
      });
      setReviewAiMap((prev) => ({
        ...prev,
        [rq.i]: {markdown: res.markdown, sources: res.sources || []},
      }));
      onRecordAIHistory({
        kind: 'solve',
        title: `Mock Review · ${rq.chName} (${rq.y})`,
        summary: res.markdown.slice(0, 450),
      });
    } catch (err) {
      setReviewAiError(err instanceof Error ? err.message : 'Failed to fetch AI visual solution.');
    } finally {
      setReviewAiLoading(false);
    }
  };

  // ==================== BUILDER PHASE ====================
  if (phase === 'builder') {
    const chapterPresets = [
      {label: 'Topic Sprint', count: 10, min: 20},
      {label: 'Chapter Standard', count: 20, min: 40},
      {label: 'NTA Section', count: 25, min: 60},
    ];
    const fullPresets = [
      {label: 'Quick Sprint', count: 15, min: 30},
      {label: 'Mini Paper', count: 30, min: 75},
      {label: 'Half Paper', count: 45, min: 110},
      {label: 'Full JEE Main', count: 75, min: 180},
    ];
    const epkPresets = [
      {label: 'Quick Non-PYQ', count: 9, min: 20},
      {label: 'Standard Non-PYQ', count: 15, min: 35},
      {label: 'Full 30Q PCM', count: 30, min: 70},
    ];

    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-6">
        <VisualBanner
          src={VISUAL_ASSETS.cbtArena}
          alt="JEE Main CBT mock test exam arena banner"
          fallbackGradient="from-[#0A0E17] via-[#0F2C4C] to-[#111827]"
          className="p-5 sm:p-7"
        >
          <div className="max-w-2xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-amber-300">
              NTA Pattern CBT Simulator · +4 / −1 Marking · ExamPrepKaro Integrated
            </p>
            <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-white tracking-tight mt-1">
              ExamPrepKaro NTA &amp; JEE Main CBT Mock Arena
            </h1>
            <p className="text-xs sm:text-sm text-slate-200/90 mt-2 leading-relaxed">
              Sit authentic NTA-style <strong>Non-PYQ ExamPrepKaro mocks across all three subjects (Physics, Chemistry, Mathematics)</strong>, or build custom Chapter-Wise &amp; Full PCM PYQ mocks with split-screen Rough Pad.
            </p>
          </div>
        </VisualBanner>

        {/* 3-Tab Mode Switcher: ExamPrepKaro NTA | Chapter-Wise | Full PCM */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1.5 rounded-2xl bg-slate-200/75 dark:bg-[#11182B] border border-slate-200 dark:border-slate-800 max-w-2xl">
          <button
            type="button"
            data-testid="mock-tab-examprepkaro"
            onClick={() => switchMode('examprepkaro')}
            className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
              config.mode === 'examprepkaro'
                ? 'bg-[#0F4C81] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ShieldCheck className="w-4 h-4 text-amber-300" />
            ExamPrepKaro NTA
          </button>
          <button
            type="button"
            onClick={() => switchMode('chapter')}
            className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
              config.mode === 'chapter'
                ? 'bg-[#0F4C81] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Layers className="w-4 h-4" />
            Chapter-Wise Mock
          </button>
          <button
            type="button"
            onClick={() => switchMode('full')}
            className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
              config.mode === 'full'
                ? 'bg-[#0F4C81] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Timer className="w-4 h-4" />
            Full PCM Mock
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Config Panel */}
          <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] p-5 sm:p-6 space-y-6">
            {config.mode === 'examprepkaro' ? (
              <div data-testid="examprepkaro-panel" className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200/80 dark:border-slate-800">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Strictly Non-PYQ Original Questions · Mock Tests Only
                    </div>
                    <h2 className="font-display font-bold text-lg text-slate-900 dark:text-white mt-0.5">
                      ExamPrepKaro NTA 3-Subject Non-PYQ Mock Builder
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      Zero repeated past-year JEE Main PYQs — 100% original NTA ExamPrepKaro-style mock test questions across Physics, Chemistry &amp; Mathematics.
                    </p>
                  </div>
                  <a
                    href={EXAMPREPKARO_PORTAL_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-xs font-bold text-blue-700 dark:text-sky-300 hover:bg-blue-100 shrink-0"
                  >
                    <span>NTA ExamPrepKaro Portal</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                {/* All 3 Subjects Selector */}
                <div>
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-2">
                    Select Subjects (All 3 PCM Subjects Available)
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    {(
                      [
                        ['ph', 'Physics', '10 Non-PYQ'],
                        ['ch', 'Chemistry', '10 Non-PYQ'],
                        ['ma', 'Mathematics', '10 Non-PYQ'],
                      ] as Array<[SubjectKey, string, string]>
                    ).map(([sk, label, sub]) => {
                      const active = epkSubjects.includes(sk);
                      return (
                        <button
                          key={sk}
                          type="button"
                          data-testid={`epk-sub-${sk}`}
                          onClick={() => toggleEpkSubject(sk)}
                          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                            active
                              ? 'border-blue-700 bg-blue-700 text-white shadow-xs'
                              : 'border-slate-200 dark:border-slate-800 bg-[#FAF9F5] dark:bg-[#162038] text-slate-700 dark:text-slate-300 hover:border-blue-400'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs sm:text-sm font-bold">{label}</span>
                            {active && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                          </div>
                          <div
                            className={`text-[11px] mt-0.5 ${
                              active ? 'text-sky-100' : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {sub}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Paper Length Presets */}
                <div>
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-2">
                    Non-PYQ Mock Length
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {epkPresets.map((p) => {
                      const active = epkCount === p.count;
                      return (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => {
                            setEpkCount(p.count);
                            setEpkDurationMin(p.min);
                          }}
                          className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-blue-700 bg-blue-50/70 dark:bg-blue-950/40 text-blue-800 dark:text-sky-300'
                              : 'border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 hover:border-blue-400'
                          }`}
                        >
                          <div className="text-xs font-bold">{p.label}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                            {Math.min(p.count, epkAvailableCount)} Qs · {p.min} min
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {errorMsg && (
                  <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{errorMsg}</p>
                )}

                {showEpkAiLock && !specialAccessUnlocked && (
                  <SpecialAccessGate
                    compact
                    title="Fresh AI ExamPrepKaro Generator — Special Access"
                    description="Built-in 30-question Non-PYQ ExamPrepKaro mocks work anytime. Enter your Special Access code to generate unlimited fresh AI Non-PYQ papers on demand."
                    onUnlocked={() => {
                      onUnlockSpecialAccess();
                      setShowEpkAiLock(false);
                      void startExamPrepKaroFreshAI(true);
                    }}
                    onGoToSettings={onGoToSettings}
                  />
                )}

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                  <button
                    type="button"
                    data-testid="start-epk-mock-btn"
                    onClick={startExamPrepKaroBuiltIn}
                    className="min-h-[46px] px-6 rounded-xl bg-[#0F4C81] hover:bg-[#1D4ED8] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-xs"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>
                      Start Non-PYQ Mock ({Math.min(epkCount, epkAvailableCount)} Qs)
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={epkGeneratingAI}
                    onClick={() => void startExamPrepKaroFreshAI()}
                    className="min-h-[46px] px-4 rounded-xl border border-amber-400/70 bg-amber-50/80 dark:bg-amber-950/30 hover:bg-amber-100/80 text-amber-900 dark:text-amber-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {epkGeneratingAI ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Generating Non-PYQ Paper...</span>
                      </>
                    ) : specialAccessUnlocked ? (
                      <>
                        <Sparkles className="w-4 h-4" />
                        <span>Generate Fresh AI Non-PYQ Paper</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-3.5 h-3.5" />
                        <span>Fresh AI Non-PYQ Paper (Special Access)</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Chapter-Wise Selector or Full PCM */}
                {config.mode === 'chapter' ? (
                  <div className="space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        Select Subject &amp; Chapters ({config.chapterIds.length} selected)
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setConfig((prev) => ({
                              ...prev,
                              chapterIds: Array.from(
                                new Set([
                                  ...prev.chapterIds,
                                  ...activeSubjectObj.chs.map((c) => c.id),
                                ]),
                              ),
                            }))
                          }
                          className="text-xs font-semibold text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
                        >
                          Select all {activeSubjectObj.short}
                        </button>
                        {config.chapterIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setConfig((prev) => ({...prev, chapterIds: []}))}
                            className="text-xs font-medium text-slate-500 hover:text-rose-500 cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {index.subjects.map((s) => {
                        const countSel = s.chs.filter((c) => config.chapterIds.includes(c.id)).length;
                        const active = chapterSubject === s.k;
                        return (
                          <button
                            key={s.k}
                            type="button"
                            onClick={() => {
                              setChapterSubject(s.k);
                              setChapterSearch('');
                            }}
                            className={`min-h-[40px] px-3 rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                              active
                                ? 'border-blue-700 bg-blue-700 text-white'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#162038] text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            <span>{s.short}</span>
                            {countSel > 0 && (
                              <span className="font-mono text-[11px] opacity-90">({countSel})</span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={chapterSearch}
                        onChange={(e) => setChapterSearch(e.target.value)}
                        placeholder={`Filter ${activeSubjectObj.short} chapters...`}
                        className="w-full min-h-[38px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0C1222] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                      />
                    </div>

                    <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-[#0A1020]/60 p-2 max-h-[188px] overflow-y-auto">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {visibleChapters.map((ch) => {
                          const checked = config.chapterIds.includes(ch.id);
                          return (
                            <button
                              key={ch.id}
                              type="button"
                              onClick={() => toggleChapter(ch.id)}
                              className={`px-3 py-2 rounded-xl border text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                checked
                                  ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-500/15 text-blue-800 dark:text-sky-200 font-semibold'
                                  : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#0D1426] text-slate-700 dark:text-slate-300 hover:border-blue-400/60'
                              }`}
                            >
                              <span className="truncate flex items-center gap-2">
                                <span
                                  className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                                    checked
                                      ? 'bg-blue-700 text-white'
                                      : 'border border-slate-300 dark:border-slate-600'
                                  }`}
                                >
                                  {checked && <Check className="w-3 h-3 stroke-[3]" />}
                                </span>
                                <span className="truncate">{ch.name}</span>
                              </span>
                              <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                                {ch.count}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2.5">
                      Subjects Included
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {index.subjects.map((s) => {
                        const selected = config.subjects.includes(s.k);
                        return (
                          <button
                            key={s.k}
                            type="button"
                            onClick={() => toggleSubject(s.k)}
                            className={`min-h-[44px] px-3 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                              selected
                                ? 'border-blue-700 bg-blue-700 text-white'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#162038] text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {selected && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                            <span>{s.short}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Presets */}
                <div>
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2.5">
                    NTA Exam Pattern
                  </div>
                  <div
                    className={`grid gap-2 ${
                      config.mode === 'chapter' ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'
                    }`}
                  >
                    {(config.mode === 'chapter' ? chapterPresets : fullPresets).map((p) => {
                      const active = config.count === p.count && config.durationMin === p.min;
                      return (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() =>
                            setConfig((prev) => ({...prev, count: p.count, durationMin: p.min}))
                          }
                          className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-blue-700 bg-blue-50/70 dark:bg-blue-950/40 text-blue-800 dark:text-sky-300'
                              : 'border-slate-200 dark:border-slate-800 hover:border-blue-400 text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          <div className="text-xs font-bold">{p.label}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                            {p.count} Qs · {p.min} min
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Bank Mode + Difficulty + Unattempted */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div>
                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                      Question Track
                    </div>
                    <select
                      aria-label="Mock question track"
                      value={config.bankMode}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          bankMode: e.target.value as BankMode | 'all',
                        }))
                      }
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1120] text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                    >
                      <option value="all">All PYQs (2019–2026)</option>
                      <option value="top1500">{BANK_MODE_META.top1500.label}</option>
                      <option value="ordinary2021_2026">
                        {BANK_MODE_META.ordinary2021_2026.label}
                      </option>
                      <option value="model_based">{BANK_MODE_META.model_based.label}</option>
                    </select>
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                      Difficulty
                    </div>
                    <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800">
                      {(
                        [
                          ['all', 'Mix'],
                          [0, 'E'],
                          [1, 'M'],
                          [2, 'H'],
                        ] as Array<['all' | DifficultyCode, string]>
                      ).map(([val, label]) => (
                        <button
                          key={String(val)}
                          type="button"
                          onClick={() => setConfig((prev) => ({...prev, difficulty: val}))}
                          className={`min-h-[34px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                            config.difficulty === val
                              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                      Fresh Filter
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setConfig((prev) => ({...prev, unattemptedOnly: !prev.unattemptedOnly}))
                      }
                      className={`w-full min-h-[42px] px-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                        config.unattemptedOnly
                          ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/35 text-blue-700 dark:text-sky-300'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#162038] text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <span>Unattempted only</span>
                      <span>{config.unattemptedOnly ? 'On' : 'Off'}</span>
                    </button>
                  </div>
                </div>

                {errorMsg && (
                  <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{errorMsg}</p>
                )}

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {availablePool.length.toLocaleString()} matching PYQs · Drawing{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {Math.min(config.count, availablePool.length)}
                    </strong>{' '}
                    questions ({config.durationMin} min)
                  </div>
                  <button
                    type="button"
                    disabled={loadingExam || availablePool.length === 0}
                    onClick={() => void startMock()}
                    className="min-h-[46px] px-6 rounded-xl bg-[#0F4C81] hover:bg-[#1D4ED8] disabled:opacity-40 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>
                      {loadingExam
                        ? 'Preparing Test...'
                        : config.mode === 'chapter'
                          ? 'Start Chapter Mock'
                          : 'Start PCM Mock'}
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Past Mock History */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] p-5 flex flex-col">
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white mb-3">
              Recent Mock Tests
            </h2>
            {history.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-8 text-xs text-slate-500 dark:text-slate-400">
                <Timer className="w-6 h-6 text-slate-400 mb-2" />
                <p>No mock tests completed yet.</p>
                <p className="mt-1">Your ExamPrepKaro &amp; JEE Main CBT scores appear here.</p>
              </div>
            ) : (
              <div className="space-y-3 overflow-y-auto max-h-[420px]">
                {history.slice(0, 10).map((h) => {
                  const acc =
                    h.correct + h.wrong > 0
                      ? Math.round((100 * h.correct) / (h.correct + h.wrong))
                      : 0;
                  return (
                    <div
                      key={h.id}
                      className="p-3.5 rounded-xl border border-slate-100 dark:border-slate-800/90 bg-[#FAF9F5] dark:bg-[#0C1222]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {h.title}
                        </span>
                        <span className="font-mono text-xs font-bold text-blue-700 dark:text-sky-400 tabular-nums shrink-0">
                          {h.score}/{h.maxScore}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {new Date(h.date).toLocaleDateString()} · {h.correct}✓ · {h.wrong}✕ · {acc}%
                        acc
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ==================== EXAM PHASE ====================
  if (phase === 'exam') {
    const q = examQuestions[currentIdx];
    const currentAns = answers[q.i] ?? '';
    const isMarked = Boolean(marked[q.i]);
    const answeredCount = Object.values(answers).filter((v) => v.trim() !== '').length;
    const markedCount = Object.values(marked).filter(Boolean).length;

    return (
      <div className="min-h-screen flex flex-col">
        {/* Sticky CBT Exam Header */}
        <div className="sticky top-0 z-30 h-14 px-3 sm:px-6 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0D1322]/95 backdrop-blur-md flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowPalette(true)}
            className="min-h-[40px] px-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
          >
            <Grid2x2 className="w-4 h-4 text-blue-700 dark:text-sky-400" />
            <div className="text-left">
              <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                Q {currentIdx + 1} / {examQuestions.length}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[160px]">
                {q.subName} · {q.chName}
              </div>
            </div>
          </button>

          <div className="flex items-center gap-2">
            <ExamCountdownChip
              initialSec={totalSec}
              examRunId={examRunId}
              remainingRef={remainingSecRef}
              onTimeUp={finalizeExam}
            />

            <button
              type="button"
              onClick={() => setShowScratchpad((s) => !s)}
              aria-label="Toggle split rough pad"
              className={`min-h-[38px] min-w-[38px] px-2.5 rounded-xl border flex items-center justify-center gap-1 text-xs font-semibold cursor-pointer ${
                showScratchpad
                  ? 'border-blue-700 bg-blue-700 text-white'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] text-slate-700 dark:text-slate-200'
              }`}
            >
              <PenTool className="w-4 h-4" />
              <span className="hidden sm:inline">Rough</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSubmitModal(true)}
              className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
            >
              Submit
            </button>
          </div>
        </div>

        {/* Split-Screen Question + Rough Pad Workspace */}
        <div
          className={`flex-1 w-full mx-auto px-4 sm:px-6 pt-5 pb-28 ${
            showScratchpad
              ? 'max-w-7xl grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_420px] gap-5 items-start'
              : 'max-w-3xl'
          }`}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 mb-4">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-bold text-blue-700 dark:text-sky-400">{q.subName}</span>
                <span>·</span>
                <span>{q.chName}</span>
                <span>·</span>
                <span>{q.p}</span>
                <span>·</span>
                <span className="font-mono font-bold tabular-nums">
                  +{q.m[0] || 4} / −{q.m[1] > 0 ? q.m[1] : 1}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setMarked((m) => ({...m, [q.i]: !m[q.i]}))}
                className={`min-h-[34px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  isMarked
                    ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-amber-400'
                }`}
              >
                <Flag className={`w-3.5 h-3.5 ${isMarked ? 'fill-current' : ''}`} />
                <span>{isMarked ? 'Marked' : 'Mark for Review'}</span>
              </button>
            </div>

            <div
              data-testid="mock-exam-question"
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] p-5 sm:p-7 text-[16px] sm:text-[17px] leading-[1.78] text-slate-900 dark:text-slate-100"
            >
              <MathContent html={q.q} />
            </div>

            <div className="mt-5">
              {q.t === 0 ? (
                <div className="space-y-2.5">
                  {q.o.map((optHtml, oi) => {
                    const selected = currentAns === String(oi);
                    return (
                      <button
                        key={oi}
                        type="button"
                        onClick={() => setAnswers((prev) => ({...prev, [q.i]: String(oi)}))}
                        className={`w-full text-left rounded-2xl border p-4 flex items-start gap-3.5 min-h-[56px] transition-colors cursor-pointer ${
                          selected
                            ? 'border-blue-700 dark:border-sky-400 bg-blue-50/70 dark:bg-blue-950/40'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] hover:border-blue-400'
                        }`}
                      >
                        <span
                          className={`w-8 h-8 rounded-xl font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                            selected
                              ? 'bg-blue-700 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {LETTERS[oi]}
                        </span>
                        <div className="flex-1 min-w-0 text-[15px] sm:text-base leading-relaxed text-slate-900 dark:text-slate-100 pt-0.5">
                          <MathContent html={optHtml} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] p-5">
                  <label
                    htmlFor="mock-num-input"
                    className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2"
                  >
                    Numerical Answer
                  </label>
                  <input
                    id="mock-num-input"
                    type="text"
                    inputMode="decimal"
                    value={currentAns}
                    onChange={(e) => setAnswers((prev) => ({...prev, [q.i]: e.target.value}))}
                    placeholder="Type numeric value"
                    className="w-full min-h-[48px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] font-mono text-base font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
                  />
                </div>
              )}
            </div>
          </div>

          {showScratchpad && (
            <ScratchpadDrawer
              open={showScratchpad}
              mode="split"
              onClose={() => setShowScratchpad(false)}
              questionLabel={`Mock Q ${currentIdx + 1} · ${q.chName}`}
            />
          )}
        </div>

        {/* Sticky Bottom CBT Nav Bar */}
        <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0D1322]/95 backdrop-blur-md px-3 sm:px-6 pt-2.5 pb-safe">
          <div className="max-w-3xl mx-auto flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                disabled={currentIdx === 0}
                className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#151E35] text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 disabled:opacity-35 inline-flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span className="hidden sm:inline">Prev</span>
              </button>
              <button
                type="button"
                disabled={!currentAns}
                onClick={() =>
                  setAnswers((prev) => {
                    const copy = {...prev};
                    delete copy[q.i];
                    return copy;
                  })
                }
                className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 disabled:opacity-35 cursor-pointer"
              >
                Clear
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                if (currentIdx < examQuestions.length - 1) {
                  setCurrentIdx(currentIdx + 1);
                } else {
                  setShowSubmitModal(true);
                }
              }}
              className="min-h-[44px] px-5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>{currentIdx < examQuestions.length - 1 ? 'Save & Next' : 'Finish & Submit'}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* CBT Question Palette */}
        {showPalette && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
            onClick={() => setShowPalette(false)}
          >
            <div
              className="w-full sm:max-w-lg max-h-[80vh] rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#11182B] border border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Test Palette
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {answeredCount} answered · {markedCount} marked ·{' '}
                    {examQuestions.length - answeredCount} left
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPalette(false)}
                  className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 sm:p-5 overflow-y-auto grid grid-cols-6 sm:grid-cols-8 gap-2">
                {examQuestions.map((item, i) => {
                  const ans = Boolean(answers[item.i]?.trim());
                  const mrk = Boolean(marked[item.i]);
                  let cls =
                    'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#162038] text-slate-700 dark:text-slate-300';
                  if (mrk) {
                    cls =
                      'border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300';
                  } else if (ans) {
                    cls =
                      'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300';
                  }
                  if (i === currentIdx) {
                    cls += ' ring-2 ring-blue-600';
                  }
                  return (
                    <button
                      key={item.i}
                      type="button"
                      onClick={() => {
                        setCurrentIdx(i);
                        setShowPalette(false);
                      }}
                      className={`min-h-[42px] rounded-xl border font-mono text-xs font-semibold tabular-nums cursor-pointer ${cls}`}
                    >
                      {i + 1}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Submit Confirmation Modal */}
        {showSubmitModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
            onClick={() => setShowSubmitModal(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#11182B] border border-slate-200 dark:border-slate-800 p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                Submit Mock Test?
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
                You answered{' '}
                <strong className="text-slate-900 dark:text-white">{answeredCount}</strong> of{' '}
                {examQuestions.length} questions ({markedCount} marked for review).
              </p>
              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(false)}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-800 text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Resume
                </button>
                <button
                  type="button"
                  onClick={finalizeExam}
                  className="min-h-[42px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold cursor-pointer"
                >
                  Submit Test
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==================== RESULT SCORECARD ====================
  if (phase === 'result') {
    const res = evaluateExam();
    const attempted = res.correct + res.wrong;
    const accuracy = attempted > 0 ? Math.round((100 * res.correct) / attempted) : 0;
    const spent = finalSpentSec;

    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] p-6 sm:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-100 dark:border-slate-800">
            <div>
              <div className="text-xs font-bold text-blue-700 dark:text-sky-400">{examTitle}</div>
              <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">
                {res.score}{' '}
                <span className="text-lg font-medium text-slate-400">/ {res.maxScore}</span>
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                Completed in {formatTimer(spent)} · {accuracy}% accuracy
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setReviewIdx(0);
                  setShowReviewLock(false);
                  setPhase('review');
                }}
                className="min-h-[44px] px-5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                Review Solutions
              </button>
              <button
                type="button"
                onClick={() => setPhase('builder')}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-800 text-sm font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>New Test</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 py-6 border-b border-slate-100 dark:border-slate-800">
            <div>
              <div className="text-xl sm:text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {res.correct}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Correct (+4)</div>
            </div>
            <div>
              <div className="text-xl sm:text-2xl font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                {res.wrong}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Incorrect (−1)</div>
            </div>
            <div>
              <div className="text-xl sm:text-2xl font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                {res.unattempted}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Unattempted</div>
            </div>
          </div>

          <div className="pt-6 space-y-3">
            <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Subject Breakdown
            </h2>
            {Object.values(res.bySub)
              .filter((s) => s.total > 0)
              .map((s) => (
                <div
                  key={s.name}
                  className="flex items-center justify-between py-2.5 border-b border-slate-100 dark:border-slate-800/80 last:border-0 text-sm"
                >
                  <span className="font-semibold text-slate-900 dark:text-white">{s.name}</span>
                  <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                      {s.correct}✓
                    </span>
                    <span className="text-rose-600 dark:text-rose-400 font-medium">{s.wrong}✕</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      {s.score}/{s.maxScore}
                    </span>
                  </div>
                </div>
              ))}
          </div>
        </div>
      </div>
    );
  }

  // ==================== SOLUTION REVIEW PHASE ====================
  const rq = examQuestions[reviewIdx];
  const userResp = answers[rq.i] ?? '';
  const verdict = userResp.trim() !== '' ? judgeAnswer(rq, userResp) : null;
  const correctKeyNum = Number(rq.k);
  const reviewAi = reviewAiMap[rq.i];

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-5 sm:py-7 pb-20">
      <div className="flex items-center justify-between gap-3 mb-5">
        <button
          type="button"
          onClick={() => setPhase('result')}
          className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Scorecard</span>
        </button>

        <span className="font-mono text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
          Review Q {reviewIdx + 1} / {examQuestions.length}
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={reviewIdx === 0}
            onClick={() => {
              setReviewIdx((i) => i - 1);
              setReviewAiError(null);
              setShowReviewLock(false);
            }}
            className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] flex items-center justify-center disabled:opacity-35 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={reviewIdx >= examQuestions.length - 1}
            onClick={() => {
              setReviewIdx((i) => i + 1);
              setReviewAiError(null);
              setShowReviewLock(false);
            }}
            className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] flex items-center justify-center disabled:opacity-35 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Review Metadata */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            {formatShift(rq.p, rq.y)}
          </span>
          <span>·</span>
          <span>{rq.chName}</span>
          <span>·</span>
          <span>{DIFF_LABELS[rq.d]}</span>
          <span>·</span>
          <span
            className={
              verdict === null
                ? 'text-slate-500 font-medium'
                : verdict.ok
                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                  : 'text-rose-600 dark:text-rose-400 font-semibold'
            }
          >
            {verdict === null ? 'Unattempted' : verdict.ok ? 'Correct' : 'Incorrect'}
          </span>
        </div>

        <button
          type="button"
          disabled={reviewAiLoading}
          onClick={() => void handleReviewAISolve(rq)}
          className="px-3 py-1.5 rounded-xl bg-[#0F4C81] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          {reviewAiLoading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : specialAccessUnlocked ? (
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
          ) : (
            <Lock className="w-3.5 h-3.5 text-amber-300" />
          )}
          AI Visual Solution
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] p-5 sm:p-6 text-[16px] leading-[1.78]">
        <MathContent html={rq.q} />
      </div>

      {rq.t === 0 ? (
        <div className="mt-4 space-y-2">
          {rq.o.map((optHtml, oi) => {
            const isKey = oi === correctKeyNum;
            const isUser = userResp === String(oi);
            let cls = 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B]';
            if (isKey) cls = 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30';
            else if (isUser && !isKey) cls = 'border-rose-500 bg-rose-50/70 dark:bg-rose-950/30';
            return (
              <div key={oi} className={`rounded-2xl border p-4 flex items-start gap-3 ${cls}`}>
                <span className="w-7 h-7 rounded-lg font-mono text-xs font-bold flex items-center justify-center bg-slate-100 dark:bg-slate-800 shrink-0">
                  {LETTERS[oi]}
                </span>
                <div className="flex-1 text-sm sm:text-base">
                  <MathContent html={optHtml} />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="mt-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] p-4 flex items-center justify-between text-sm font-mono">
          <span>Your answer: {userResp || '—'}</span>
          <span className="text-emerald-600 dark:text-emerald-400 font-bold">
            Key: {String(rq.k)}
          </span>
        </div>
      )}

      {showReviewLock && !specialAccessUnlocked && (
        <div className="mt-4">
          <SpecialAccessGate
            compact
            title="AI Visual Solutions in Mock Review — Special Access"
            description="Official verified solutions remain free below. Enter your Special Access code to unlock deep Gemini visual diagrams & voice walkthroughs."
            onUnlocked={() => {
              onUnlockSpecialAccess();
              setShowReviewLock(false);
              void handleReviewAISolve(rq, true);
            }}
            onGoToSettings={onGoToSettings}
          />
        </div>
      )}

      {reviewAiError && (
        <div className="mt-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-600 dark:text-rose-300">
          {reviewAiError}
        </div>
      )}

      {reviewAi && (
        <div className="mt-4 rounded-2xl border border-blue-300/70 dark:border-sky-500/35 bg-white dark:bg-[#11182B] p-5 sm:p-6">
          <div className="text-xs font-bold text-blue-700 dark:text-sky-400 mb-3 inline-flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            AI Visual Solution
          </div>
          <AIMarkdown
            content={reviewAi.markdown}
            sources={reviewAi.sources}
            showVoiceControls
            voiceEnabled={voiceEnabled}
            onToggleVoice={onToggleVoice}
          />
        </div>
      )}

      {rq.s && (
        <div className="mt-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] p-5 sm:p-6">
          <div className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-3">
            Verified Official Solution
          </div>
          <div className="text-[15px] leading-[1.8]">
            <MathContent html={rq.s} />
          </div>
        </div>
      )}
    </div>
  );
};
