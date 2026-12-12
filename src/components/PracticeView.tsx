import React, {useEffect, useMemo, useRef, useState} from 'react';
import {AnimatePresence, motion} from 'motion/react';
import {
  ArrowLeft,
  Award,
  BarChart3,
  Bookmark,
  BookOpen,
  Bot,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Eye,
  Flag,
  Globe,
  Grid2x2,
  Lightbulb,
  Loader2,
  Lock,
  NotebookPen,
  Pause,
  PenTool,
  Play,
  RefreshCw,
  RotateCcw,
  ScanSearch,
  Sparkles,
  Volume2,
  VolumeX,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import {
  buildExternalQuestionPrompt,
  copyTextSafe,
  requestAIHint,
  requestAISolution,
  requestInAppWebSearch,
  requestPracticeReview,
} from '../lib/aiClient';
import {TEACHER_PROFILES} from '../lib/assets';
import {
  MODEL_ARCHETYPE_META,
  classifyModelArchetype,
  classifyQuestionTopic,
  extractPlainQuestionText,
} from '../lib/questionClassifier';
import {renderQuestionToLensSnapshot} from '../lib/questionSnapshot';
import {DIFF_LABELS, formatShift, formatTimer, judgeAnswer} from '../lib/richMath';
import {speakTeacherText, stopSpeaking} from '../lib/voiceEngine';
import type {
  AIHistoryEntry,
  AIServiceSettings,
  AttemptRecord,
  EnrichedQuestion,
  FontScale,
  LensSnapshotPayload,
  MistakeTag,
  ModernPreferences,
  PracticeSessionAttempt,
  QuestionNoteRecord,
  TeacherId,
  WebSource,
} from '../types';
import {AILensView} from './AILensView';
import {AIMarkdown} from './AIMarkdown';
import {MathContent} from './MathContent';
import {ScratchpadDrawer} from './ScratchpadDrawer';
import {SpecialAccessGate} from './SpecialAccessGate';

function playFeedbackChime(ok: boolean) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = ok ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(ok ? 587.33 : 240, ctx.currentTime);
    if (ok) {
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.11);
    } else {
      osc.frequency.exponentialRampToValueAtTime(175, ctx.currentTime + 0.14);
    }
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.19);
    setTimeout(() => void ctx.close().catch(() => {}), 250);
  } catch {
    // ignore audio autoplay restrictions
  }
}

interface PracticeViewProps {
  questions: EnrichedQuestion[];
  initialIndex: number;
  contextTitle: string;
  attempts: Record<string, AttemptRecord>;
  bookmarks: Record<string, 1>;
  notes: Record<string, QuestionNoteRecord>;
  aiSettings: AIServiceSettings;
  aiHistory?: AIHistoryEntry[];
  modernPrefs?: ModernPreferences;
  fontScale: FontScale;
  specialAccessUnlocked: boolean;
  openScratchpadSignal?: number;
  onUnlockSpecialAccess: () => void;
  onGoToSettings: () => void;
  onToggleVoice: () => void;
  onBack: () => void;
  onRecordAttempt: (q: EnrichedQuestion, response: string, ok: boolean, elapsedSec: number) => void;
  onToggleBookmark: (uid: string) => void;
  onSaveNote: (record: QuestionNoteRecord) => void;
  onRecordAIHistory: (entry: Omit<AIHistoryEntry, 'id' | 'createdAt'>) => void;
  onAskMentor?: (prompt: string) => void;
  onQuestionChange?: (q: EnrichedQuestion, index: number) => void;
  onToast: (message: string, tone?: 'ok' | 'bad' | 'neutral') => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

const MISTAKE_TAGS: Array<{id: MistakeTag; label: string}> = [
  {id: 'none', label: 'No Tag'},
  {id: 'concept_gap', label: 'Concept Gap'},
  {id: 'silly_mistake', label: 'Silly Mistake'},
  {id: 'formula_forgot', label: 'Formula Forgot'},
  {id: 'time_pressure', label: 'Time Pressure'},
];

type PaletteFilter = 'all' | 'unattempted' | 'correct' | 'wrong' | 'bookmarked';

interface PracticeTimerControlProps {
  resetKey: string;
  paused: boolean;
  checked: boolean;
  hidden: boolean;
  visible: boolean;
  elapsedRef: React.MutableRefObject<number>;
  sessionTotalRef: React.MutableRefObject<number>;
  onTogglePause: () => void;
}

const PracticeTimerControl = React.memo(function PracticeTimerControl({
  resetKey,
  paused,
  checked,
  hidden,
  visible,
  elapsedRef,
  sessionTotalRef,
  onTogglePause,
}: PracticeTimerControlProps) {
  const [displaySec, setDisplaySec] = useState(0);

  useEffect(() => {
    elapsedRef.current = 0;
    setDisplaySec(0);
  }, [resetKey, elapsedRef]);

  useEffect(() => {
    if (hidden || paused) return;
    const handle = window.setInterval(() => {
      sessionTotalRef.current += 1;
      if (!checked) {
        elapsedRef.current += 1;
        if (visible) {
          setDisplaySec(elapsedRef.current);
        }
      }
    }, 1000);
    return () => window.clearInterval(handle);
  }, [checked, paused, hidden, visible, elapsedRef, sessionTotalRef]);

  if (!visible) return null;
  return (
    <button
      type="button"
      onClick={onTogglePause}
      title={paused ? 'Resume timer' : 'Pause timer'}
      className="hidden sm:inline-flex min-h-[36px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#FAF9F5] dark:bg-[#11182B] font-mono text-xs font-semibold text-blue-700 dark:text-sky-300 items-center gap-1 tabular-nums cursor-pointer"
    >
      {paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
      <span>{formatTimer(displaySec)}</span>
    </button>
  );
});

export const PracticeView: React.FC<PracticeViewProps> = ({
  questions,
  initialIndex,
  contextTitle,
  attempts,
  bookmarks,
  notes,
  aiSettings,
  aiHistory = [],
  modernPrefs = {
    autoCopyOnSearch: true,
    autoShowSolution: false,
    soundFeedback: true,
    showTimer: true,
    voiceEnabled: true,
  },
  fontScale,
  specialAccessUnlocked,
  openScratchpadSignal = 0,
  onUnlockSpecialAccess,
  onGoToSettings,
  onToggleVoice,
  onBack,
  onRecordAttempt,
  onToggleBookmark,
  onSaveNote,
  onRecordAIHistory,
  onAskMentor,
  onQuestionChange,
  onToast,
}) => {
  const [idx, setIdx] = useState(Math.max(0, Math.min(initialIndex, questions.length - 1)));
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [numVal, setNumVal] = useState('');
  const [checked, setChecked] = useState(false);
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  const elapsedSecRef = useRef(0);
  const [timerResetSeq, setTimerResetSeq] = useState(0);
  const [timerPaused, setTimerPaused] = useState(false);
  const [showPalette, setShowPalette] = useState(false);
  const [paletteFilter, setPaletteFilter] = useState<PaletteFilter>('all');
  const [hoveredPaletteIdx, setHoveredPaletteIdx] = useState<number | null>(null);
  const [showScratchpad, setShowScratchpad] = useState(false);
  const [showInlineLens, setShowInlineLens] = useState(false);
  const [lensSnapshot, setLensSnapshot] = useState<LensSnapshotPayload | null>(null);
  const [shakeWrong, setShakeWrong] = useState(false);

  // Session score (+4 / -1 explicit negative marking) & End Practice Analysis
  const [sessionAttempts, setSessionAttempts] = useState<Record<string, PracticeSessionAttempt>>({});
  const sessionTotalSecRef = useRef(0);
  const [summarySnapshotSec, setSummarySnapshotSec] = useState(0);
  const [showEndSummary, setShowEndSummary] = useState(false);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewMarkdown, setReviewMarkdown] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);

  // AI Hint, Gemini Solution & In-App Web Search state
  const [hints, setHints] = useState<Array<{level: 1 | 2 | 3; text: string}>>([]);
  const [hintLoading, setHintLoading] = useState(false);
  const [hintError, setHintError] = useState<string | null>(null);

  const [aiSolution, setAiSolution] = useState<string | null>(null);
  const [aiSources, setAiSources] = useState<WebSource[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [showAiLockPrompt, setShowAiLockPrompt] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const [webSearchLoading, setWebSearchLoading] = useState(false);
  const [webSearchResult, setWebSearchResult] = useState<{
    markdown: string;
    sources: WebSource[];
    model: string;
  } | null>(null);
  const [webSearchError, setWebSearchError] = useState<string | null>(null);

  // Personal Revision Note & Mistake Tag state
  const [showNotePanel, setShowNotePanel] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [mistakeTagDraft, setMistakeTagDraft] = useState<MistakeTag>('none');

  const q = questions[idx];
  const containerRef = useRef<HTMLDivElement | null>(null);
  const voiceEnabled = modernPrefs.voiceEnabled ?? true;

  // Respond to external openScratchpadSignal from Tom's full-app permissions
  useEffect(() => {
    if (openScratchpadSignal > 0) {
      setShowScratchpad(true);
    }
  }, [openScratchpadSignal]);

  const topicInfo = useMemo(() => (q ? classifyQuestionTopic(q) : null), [q]);
  const modelArchetype = useMemo(() => (q ? classifyModelArchetype(q) : null), [q]);
  const externalPrompt = useMemo(
    () => (q ? buildExternalQuestionPrompt(q, topicInfo?.label) : ''),
    [q, topicInfo],
  );

  const subjectTeacherId: TeacherId = useMemo(() => {
    if (!q) return 'tom';
    if (q.subKey === 'ph') return 'physics';
    if (q.subKey === 'ch') return 'chemistry';
    return 'maths';
  }, [q]);

  // Live session score stats (+4 / -1)
  const sessionStats = useMemo(() => {
    const list = Object.values(sessionAttempts);
    let score = 0;
    let correct = 0;
    let wrong = 0;
    let timeUsed = 0;
    const topicMap = new Map<string, {topic: string; wrong: number; total: number}>();

    for (const item of list) {
      score += item.marksDelta;
      timeUsed += item.sec;
      if (item.ok) correct++;
      else wrong++;

      const prev = topicMap.get(item.topic) || {topic: item.topic, wrong: 0, total: 0};
      prev.total++;
      if (!item.ok) prev.wrong++;
      topicMap.set(item.topic, prev);
    }

    const weakTopics = Array.from(topicMap.values())
      .filter((t) => t.wrong > 0)
      .sort((a, b) => b.wrong - a.wrong || b.total - a.total);

    return {
      score,
      maxScore: Math.max(list.length * 4, 4),
      correct,
      wrong,
      attempted: list.length,
      skipped: Math.max(0, questions.length - list.length),
      timeUsed: Math.max(timeUsed, summarySnapshotSec, sessionTotalSecRef.current),
      accuracy: list.length > 0 ? Math.round((100 * correct) / list.length) : 0,
      weakTopics,
    };
  }, [sessionAttempts, summarySnapshotSec, questions.length]);

  // Reset per-question interactive state on index change
  useEffect(() => {
    setSelectedOpt(null);
    setNumVal('');
    setChecked(false);
    setIsCorrect(null);
    setShowKey(false);
    setShowSolution(false);
    elapsedSecRef.current = 0;
    setTimerPaused(false);
    setShakeWrong(false);
    setHints([]);
    setHintError(null);
    setAiSolution(null);
    setAiSources([]);
    setAiError(null);
    setShowAiLockPrompt(false);
    setWebSearchResult(null);
    setWebSearchError(null);
    setCopiedPrompt(false);
    stopSpeaking();

    if (q) {
      const existingNote = notes[q.i];
      setNoteDraft(existingNote?.note || '');
      setMistakeTagDraft(existingNote?.mistakeTag || 'none');
      setShowNotePanel(false);
    }

    window.scrollTo({top: 0, behavior: 'instant' as ScrollBehavior});
    if (q && onQuestionChange) {
      onQuestionChange(q, idx);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, q?.i]);

  const handleCheck = () => {
    if (!q || checked) return;
    const response = q.t === 0 ? selectedOpt : numVal.trim();
    if (response === null || response === '') return;

    const verdict = judgeAnswer(q, response);
    if (!verdict) {
      onToast('No answer key available for this question', 'bad');
      return;
    }

    const plusMarks = q.m[0] || 4;
    // Explicit -1 negative marking in Practice Mode
    const minusMarks = q.m[1] > 0 ? q.m[1] : 1;
    const marksDelta = verdict.ok ? plusMarks : -minusMarks;
    const questionElapsed = elapsedSecRef.current;

    const hadPrior = Boolean(attempts[q.i]);
    setChecked(true);
    setIsCorrect(verdict.ok);
    onRecordAttempt(q, String(response), verdict.ok, questionElapsed);

    setSessionAttempts((prev) => ({
      ...prev,
      [q.i]: {
        uid: q.i,
        ok: verdict.ok,
        sec: Math.max(1, questionElapsed),
        marksDelta,
        topic: topicInfo?.label || q.chName,
        diff: q.d,
        type: q.t,
        year: q.y,
      },
    }));

    if (modernPrefs.soundFeedback) {
      playFeedbackChime(verdict.ok);
    }
    if (modernPrefs.autoShowSolution && q.s) {
      setShowSolution(true);
    }

    if (verdict.ok) {
      onToast(`Correct! +${plusMarks} marks`, 'ok');
    } else {
      setShakeWrong(true);
      setTimeout(() => setShakeWrong(false), 320);
      onToast(
        hadPrior
          ? `Incorrect (−${minusMarks} negative mark)`
          : `Incorrect (−${minusMarks}) · Saved to Mistakes`,
        'bad',
      );
    }
  };

  const handleTryAgain = () => {
    setSelectedOpt(null);
    setNumVal('');
    setChecked(false);
    setIsCorrect(null);
    setShowKey(false);
    setShowSolution(false);
    elapsedSecRef.current = 0;
    setTimerResetSeq((n) => n + 1);
    setTimerPaused(false);
  };

  const handleRequestHint = async () => {
    if (!q || hintLoading) return;
    const nextLevel = Math.min(3, hints.length + 1) as 1 | 2 | 3;
    if (hints.some((h) => h.level === nextLevel)) return;
    setHintLoading(true);
    setHintError(null);
    try {
      const res = await requestAIHint({question: q, level: nextLevel});
      setHints((prev) => [...prev, {level: nextLevel, text: res.hint}]);
      onRecordAIHistory({
        kind: 'hint',
        title: `Hint L${nextLevel} · ${q.chName} (${q.y})`,
        summary: res.hint.slice(0, 400),
      });
      if (voiceEnabled) {
        speakTeacherText(res.hint, {id: `hint_${q.i}_${nextLevel}`, teacherId: subjectTeacherId});
      }
    } catch (err) {
      setHintError(err instanceof Error ? err.message : 'Could not fetch AI hint.');
    } finally {
      setHintLoading(false);
    }
  };

  const handleRequestAISolution = async (followUp?: 'simpler' | 'shortcut', forceUnlocked = false) => {
    if (!q || aiLoading) return;
    if (!specialAccessUnlocked && !forceUnlocked) {
      setShowAiLockPrompt(true);
      return;
    }
    setShowAiLockPrompt(false);
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await requestAISolution({
        question: q,
        topicLabel: topicInfo?.label,
        settings: aiSettings,
        followUp: followUp || null,
      });
      setAiSolution(res.markdown);
      setAiSources(res.sources || []);
      onRecordAIHistory({
        kind: 'solve',
        title: `${q.chName} (${q.y})${followUp ? ` · ${followUp}` : ''}`,
        summary: res.markdown.slice(0, 500),
      });
      if (voiceEnabled) {
        speakTeacherText(res.markdown, {id: `sol_${q.i}_${followUp || 'main'}`, teacherId: subjectTeacherId});
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Could not generate AI visual solution.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleCopyExternalPrompt = async () => {
    const ok = await copyTextSafe(externalPrompt);
    if (ok) {
      setCopiedPrompt(true);
      onToast('Full question copied to clipboard', 'ok');
      setTimeout(() => setCopiedPrompt(false), 1800);
    } else {
      onToast('Could not access clipboard', 'bad');
    }
  };

  const handleInAppWebSearch = async () => {
    if (!q || webSearchLoading) return;
    if (modernPrefs.autoCopyOnSearch) {
      const copied = await copyTextSafe(externalPrompt);
      if (copied) {
        setCopiedPrompt(true);
        setTimeout(() => setCopiedPrompt(false), 1800);
        onToast('Question auto-copied · Verifying NCERT & Web in-app', 'ok');
      }
    }
    setWebSearchLoading(true);
    setWebSearchError(null);
    try {
      const res = await requestInAppWebSearch({
        query: extractPlainQuestionText(q),
        subject: q.subName,
        chapter: q.chName,
        mode: 'web_verify',
      });
      setWebSearchResult(res);
      if (voiceEnabled) {
        speakTeacherText(res.markdown, {id: `web_${q.i}`, teacherId: subjectTeacherId});
      }
    } catch (err) {
      setWebSearchError(err instanceof Error ? err.message : 'In-app web verification failed.');
    } finally {
      setWebSearchLoading(false);
    }
  };

  const handleScanQuestionInLens = () => {
    if (!q) return;
    const snap = renderQuestionToLensSnapshot(q);
    setLensSnapshot(snap);
    setShowInlineLens(true);
    onToast('Active question captured into In-App Lens', 'ok');
  };

  const handleAskMentorInApp = async () => {
    if (!q || !onAskMentor) return;
    if (modernPrefs.autoCopyOnSearch) {
      await copyTextSafe(externalPrompt);
    }
    onToast('Question copied & sent to Tom & Subject Faculty', 'ok');
    onAskMentor(externalPrompt);
  };

  const handlePersistNote = () => {
    if (!q) return;
    onSaveNote({
      questionUid: q.i,
      note: noteDraft.trim(),
      mistakeTag: mistakeTagDraft,
      updatedAt: Date.now(),
    });
    onToast('Personal note & mistake tag saved', 'ok');
  };

  const handleOpenEndPractice = async () => {
    const snapSec = Math.max(1, sessionTotalSecRef.current, sessionStats.timeUsed);
    setSummarySnapshotSec(snapSec);
    setShowEndSummary(true);
    setReviewLoading(true);
    setReviewError(null);
    try {
      const res = await requestPracticeReview({
        chapterName: contextTitle,
        subject: q?.subName || 'JEE Main',
        totalTimeSec: snapSec,
        score: sessionStats.score,
        maxScore: sessionStats.maxScore,
        correctCount: sessionStats.correct,
        wrongCount: sessionStats.wrong,
        skippedCount: sessionStats.skipped,
        weakTopics: sessionStats.weakTopics,
      });
      setReviewMarkdown(res.markdown);
      if (voiceEnabled) {
        speakTeacherText(res.markdown, {id: `review_${Date.now()}`, teacherId: 'tom'});
      }
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Could not load Tom review right now.');
    } finally {
      setReviewLoading(false);
    }
  };

  const goPrev = () => {
    if (idx > 0) setIdx(idx - 1);
  };

  const goNext = () => {
    if (idx < questions.length - 1) setIdx(idx + 1);
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showEndSummary || showInlineLens) {
        if (e.key === 'Escape') {
          setShowEndSummary(false);
          setShowInlineLens(false);
        }
        return;
      }
      if (showPalette) {
        if (e.key === 'Escape') setShowPalette(false);
        return;
      }
      const targetTag = (e.target as HTMLElement | null)?.tagName;
      const inInput = targetTag === 'INPUT' || targetTag === 'TEXTAREA';

      if (e.key === 'Enter' && !inInput) {
        if (checked) {
          e.preventDefault();
          goNext();
        } else {
          const canCheckNow = q?.t === 0 ? selectedOpt !== null : numVal.trim() !== '';
          if (canCheckNow) {
            e.preventDefault();
            handleCheck();
          }
        }
        return;
      }

      if (inInput) return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key.toLowerCase() === 'b' && q) {
        e.preventDefault();
        onToggleBookmark(q.i);
      } else if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        setShowSolution((v) => !v);
      } else if (e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setShowPalette((v) => !v);
      } else if (!checked && q?.t === 0) {
        const lower = e.key.toLowerCase();
        const optIdx =
          'abcd'.indexOf(lower) >= 0 ? 'abcd'.indexOf(lower) : '1234'.indexOf(e.key);
        if (optIdx >= 0 && optIdx < q.o.length) {
          setSelectedOpt(optIdx);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!q) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12 text-center">
        <p className="text-sm text-slate-500 dark:text-slate-400">No question selected.</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-4 px-4 py-2 rounded-xl bg-blue-700 text-white text-sm font-medium cursor-pointer"
        >
          Back
        </button>
      </div>
    );
  }

  const isBookmarked = Boolean(bookmarks[q.i]);
  const priorAttempt = attempts[q.i];
  const savedNote = notes[q.i];
  const canCheck = q.t === 0 ? selectedOpt !== null : numVal.trim() !== '';
  const correctKeyNum = Number(q.k);
  const plusMarks = q.m[0] || 4;
  const minusMarks = q.m[1] > 0 ? q.m[1] : 1;

  const stemTextClass =
    fontScale === 'compact'
      ? 'text-[15px] leading-[1.7]'
      : fontScale === 'large'
        ? 'text-[19px] leading-[1.85]'
        : 'text-[17px] leading-[1.78]';

  const appendKeypad = (val: string) => {
    if (checked) return;
    if (val === 'BS') {
      setNumVal((v) => v.slice(0, -1));
    } else if (val === 'CLR') {
      setNumVal('');
    } else if (val === '-' && numVal.includes('-')) {
      return;
    } else if (val === '.' && numVal.includes('.')) {
      return;
    } else {
      setNumVal((v) => v + val);
    }
  };

  // ==================== END PRACTICE ANALYSIS SCREEN ====================
  if (showEndSummary) {
    const avgTime =
      sessionStats.attempted > 0 ? Math.round(sessionStats.timeUsed / sessionStats.attempted) : 0;

    return (
      <div
        data-testid="practice-end-summary"
        className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 pb-16"
      >
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200/80 dark:border-slate-800">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-sky-400">
                <Award className="w-4 h-4" />
                Practice Session Complete (+4 / −1 Marking)
              </div>
              <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-slate-900 dark:text-white mt-1">
                {contextTitle}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                Total time: {formatTimer(sessionStats.timeUsed)} · Avg {avgTime}s / solved question
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowEndSummary(false)}
                className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#162038] text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Resume Practice
              </button>
              <button
                type="button"
                onClick={onBack}
                className="min-h-[42px] px-5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold cursor-pointer"
              >
                Back to Chapters
              </button>
            </div>
          </div>

          {/* Score + Time KPI Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:text-sky-400">
                Net Score (+4/−1)
              </div>
              <div className="font-display font-extrabold text-2xl text-slate-900 dark:text-white mt-1 tabular-nums">
                {sessionStats.score >= 0 ? `+${sessionStats.score}` : sessionStats.score}
                <span className="text-sm font-semibold text-slate-400">
                  {' '}
                  / {sessionStats.maxScore}
                </span>
              </div>
            </div>
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Correct (+4)
              </div>
              <div className="font-display font-extrabold text-2xl text-emerald-700 dark:text-emerald-300 mt-1 tabular-nums">
                {sessionStats.correct}
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 ml-1">
                  ({sessionStats.accuracy}%)
                </span>
              </div>
            </div>
            <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">
                Wrong (−1 each)
              </div>
              <div className="font-display font-extrabold text-2xl text-rose-700 dark:text-rose-300 mt-1 tabular-nums">
                {sessionStats.wrong}
                <span className="text-xs font-semibold text-rose-500 ml-1">
                  (−{sessionStats.wrong})
                </span>
              </div>
            </div>
            <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                Time Used
              </div>
              <div className="font-display font-extrabold text-2xl text-slate-900 dark:text-white mt-1 tabular-nums">
                {formatTimer(sessionStats.timeUsed)}
              </div>
            </div>
          </div>

          {/* Weak Areas Breakdown */}
          <div className="space-y-2.5">
            <h2 className="font-display font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-rose-600" />
              Weak Area Diagnostic
            </h2>
            {sessionStats.weakTopics.length === 0 ? (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/50 bg-emerald-50/50 dark:bg-emerald-950/20 px-4 py-3 text-xs font-medium text-emerald-800 dark:text-emerald-300">
                {sessionStats.attempted === 0
                  ? 'No questions attempted yet in this session — attempt a few questions to unlock weak-topic tracking.'
                  : 'Zero wrong answers in this session! Your accuracy on this chapter is sharp.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {sessionStats.weakTopics.map((wt) => (
                  <div
                    key={wt.topic}
                    className="rounded-xl border border-rose-200/80 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/20 px-4 py-3 flex items-center justify-between gap-2"
                  >
                    <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {wt.topic}
                    </span>
                    <span className="font-mono text-xs font-bold text-rose-600 dark:text-rose-400 shrink-0">
                      {wt.wrong}/{wt.total} wrong
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Tom's AI Practice Review */}
          <div className="rounded-2xl border border-blue-200 dark:border-blue-800/60 bg-[#FAF9F5] dark:bg-[#0D1426] p-5 space-y-3">
            <div className="flex items-center gap-3">
              <img
                src={TEACHER_PROFILES.tom.avatar}
                alt="Tom friendly study creature"
                className="w-11 h-11 rounded-full object-cover border-2 border-amber-400 shrink-0"
              />
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-sky-400">
                  Tom&apos;s Practice Review &amp; Next-Step Plan
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Friendly study creature feedback on your speed, accuracy &amp; weak sub-topics
                </p>
              </div>
            </div>

            {reviewLoading ? (
              <div className="py-6 flex items-center justify-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                <Loader2 className="w-4 h-4 text-blue-600 animate-spin" />
                <span>Tom is analyzing your timing and weak topics...</span>
              </div>
            ) : reviewError ? (
              <p className="text-xs text-rose-600 dark:text-rose-400">{reviewError}</p>
            ) : (
              reviewMarkdown && (
                <AIMarkdown
                  content={reviewMarkdown}
                  showVoiceControls
                  voiceEnabled={voiceEnabled}
                  onToggleVoice={onToggleVoice}
                  teacherId="tom"
                />
              )
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="min-h-screen flex flex-col">
      {/* Compact Sticky Top Practice Bar */}
      <div className="sticky top-0 z-30 h-14 px-2.5 sm:px-5 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B111E]/95 backdrop-blur-md flex items-center justify-between gap-1.5 sm:gap-2">
        <div className="flex items-center gap-1 sm:gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to list"
            className="min-h-[36px] min-w-[36px] sm:min-h-[38px] sm:min-w-[38px] rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowPalette(true)}
            data-testid="open-palette-btn"
            className="min-h-[36px] sm:min-h-[38px] px-1.5 sm:px-2.5 rounded-xl hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5 sm:gap-2 shrink-0 cursor-pointer"
          >
            <Grid2x2 className="w-4 h-4 text-blue-700 dark:text-sky-400 shrink-0" />
            <div className="text-left min-w-0">
              <div className="text-xs sm:text-sm font-display font-bold text-slate-900 dark:text-white tabular-nums leading-tight whitespace-nowrap">
                Q {idx + 1}/{questions.length}
              </div>
              <div className="hidden sm:block text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                {contextTitle}
              </div>
            </div>
          </button>

          {/* Live +4 / -1 Scoreboard Chip */}
          <div
            data-testid="practice-score-chip"
            className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#FAF9F5] dark:bg-[#131B2E] font-mono text-[11px] font-bold tabular-nums"
          >
            <span
              className={
                sessionStats.score >= 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }
            >
              Score {sessionStats.score >= 0 ? `+${sessionStats.score}` : sessionStats.score}
            </span>
            <span className="text-slate-300 dark:text-slate-600">|</span>
            <span className="text-emerald-600 dark:text-emerald-400">{sessionStats.correct}✓</span>
            <span className="text-rose-600 dark:text-rose-400">{sessionStats.wrong}✕</span>
          </div>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <PracticeTimerControl
            resetKey={`${idx}_${q.i}_${timerResetSeq}`}
            paused={timerPaused}
            checked={checked}
            hidden={showEndSummary}
            visible={modernPrefs.showTimer}
            elapsedRef={elapsedSecRef}
            sessionTotalRef={sessionTotalSecRef}
            onTogglePause={() => setTimerPaused((p) => !p)}
          />

          <button
            type="button"
            onClick={() => {
              if (voiceEnabled) stopSpeaking();
              onToggleVoice();
            }}
            title={voiceEnabled ? 'AI Voice ON' : 'AI Voice OFF'}
            aria-label={voiceEnabled ? 'Turn AI Voice off' : 'Turn AI Voice on'}
            className={`min-h-[36px] min-w-[36px] px-2 rounded-xl border inline-flex items-center justify-center gap-1 text-xs font-bold transition-colors cursor-pointer ${
              voiceEnabled
                ? 'border-blue-500/40 bg-blue-50 dark:bg-blue-950/35 text-blue-700 dark:text-sky-300'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] text-slate-500'
            }`}
          >
            {voiceEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span className="hidden xl:inline">{voiceEnabled ? 'Voice' : 'Muted'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowScratchpad((s) => !s)}
            data-testid="toggle-rough-btn"
            title="Toggle Split-Screen Rough Pad"
            aria-label="Toggle rough pad"
            className={`min-h-[36px] min-w-[36px] px-2 sm:px-2.5 rounded-xl border inline-flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              showScratchpad
                ? 'border-blue-600 bg-blue-700 text-white'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] text-slate-700 dark:text-slate-200 hover:border-blue-500'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Rough</span>
          </button>

          <button
            type="button"
            onClick={() => setShowNotePanel((s) => !s)}
            title="Revision note & mistake tag"
            aria-label="Revision note & mistake tag"
            className={`hidden sm:inline-flex min-h-[36px] min-w-[36px] px-2.5 rounded-xl border items-center justify-center gap-1 text-xs font-medium transition-colors cursor-pointer ${
              showNotePanel || savedNote?.note || (savedNote && savedNote.mistakeTag !== 'none')
                ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/35 text-amber-800 dark:text-amber-300'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] text-slate-700 dark:text-slate-200 hover:border-blue-500'
            }`}
          >
            <NotebookPen className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onToggleBookmark(q.i)}
            aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark question'}
            title="Bookmark (B)"
            className={`min-h-[36px] min-w-[36px] rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
              isBookmarked
                ? 'border-amber-400/70 bg-amber-50 dark:bg-amber-950/30 text-amber-600 dark:text-amber-400'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] text-slate-600 dark:text-slate-300 hover:border-blue-500'
            }`}
          >
            <Bookmark className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            data-testid="end-practice-btn"
            onClick={() => void handleOpenEndPractice()}
            className="min-h-[36px] px-2.5 sm:px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Flag className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">End Practice</span>
            <span className="sm:hidden">End</span>
          </button>
        </div>
      </div>

      {/* Main Split-Screen Container (Question NEVER hidden when Rough Pad is open!) */}
      <div
        className={`flex-1 w-full mx-auto px-3 sm:px-6 pt-5 pb-28 sm:pb-12 transition-all ${
          showScratchpad
            ? 'max-w-7xl grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_420px] gap-5 items-start'
            : 'max-w-3xl'
        }`}
      >
        {/* Question Column */}
        <div className="min-w-0">
          {/* Clean Unboxed Metadata Strip */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mb-4">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {formatShift(q.p, q.y)}
            </span>
            <span aria-hidden="true">·</span>
            <span>{q.chName}</span>
            {topicInfo && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-blue-700 dark:text-sky-400 font-semibold">
                  {topicInfo.label}
                </span>
              </>
            )}
            {modelArchetype && (
              <>
                <span aria-hidden="true">·</span>
                <span>{MODEL_ARCHETYPE_META[modelArchetype].shortLabel}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>{DIFF_LABELS[q.d]}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono font-bold tabular-nums text-slate-700 dark:text-slate-200">
              +{plusMarks} / −{minusMarks}
            </span>
            {priorAttempt && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    priorAttempt.f === 'c'
                      ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                      : 'text-rose-600 dark:text-rose-400 font-medium'
                  }
                >
                  Previously {priorAttempt.f === 'c' ? 'Correct' : 'Incorrect'} ({priorAttempt.n}x)
                </span>
              </>
            )}
          </div>

          {/* Personal Note & Mistake Tag Drawer */}
          {showNotePanel && (
            <div className="mb-4 rounded-2xl border border-amber-300/70 dark:border-amber-700/60 bg-amber-50/50 dark:bg-amber-950/20 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Personal Revision Note &amp; Mistake Tag
                </span>
                <button
                  type="button"
                  onClick={() => setShowNotePanel(false)}
                  className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                >
                  Close
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {MISTAKE_TAGS.map((tag) => (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => setMistakeTagDraft(tag.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      mistakeTagDraft === tag.id
                        ? 'bg-blue-700 text-white'
                        : 'bg-white dark:bg-[#11182B] border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {tag.label}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Write your shortcut formula, trap alert, or concept note..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1322] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handlePersistNote}
                  className="px-3.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
                >
                  Save Note
                </button>
              </div>
            </div>
          )}

          {/* Question Card */}
          <div
            data-testid="practice-question-card"
            className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#11182B] p-5 sm:p-7 shadow-xs"
          >
            <div className={`${stemTextClass} text-slate-900 dark:text-slate-100`}>
              <MathContent html={q.q} />
            </div>
          </div>

          {/* Options (MCQ) or Numerical Input */}
          <div className="mt-5">
            {q.t === 0 ? (
              <div className="space-y-2.5">
                {q.o.map((optHtml, oi) => {
                  const isSelected = selectedOpt === oi;
                  const isKey = oi === correctKeyNum;
                  const revealKey = checked || showKey;

                  let stateClasses =
                    'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] hover:border-blue-500 dark:hover:border-sky-400/80';
                  let badgeClasses =
                    'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300';

                  if (revealKey && isKey) {
                    stateClasses =
                      'border-emerald-500 dark:border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30';
                    badgeClasses = 'bg-emerald-600 text-white';
                  } else if (checked && isSelected && !isKey) {
                    stateClasses =
                      'border-rose-500 dark:border-rose-500 bg-rose-50/70 dark:bg-rose-950/30';
                    badgeClasses = 'bg-rose-600 text-white';
                  } else if (isSelected) {
                    stateClasses =
                      'border-blue-700 dark:border-sky-400 bg-blue-50/60 dark:bg-blue-950/35';
                    badgeClasses = 'bg-blue-700 text-white';
                  }

                  return (
                    <button
                      key={oi}
                      type="button"
                      disabled={checked}
                      onClick={() => setSelectedOpt(oi)}
                      className={`w-full text-left rounded-2xl border p-4 flex items-start gap-3.5 transition-all min-h-[56px] cursor-pointer ${stateClasses} ${
                        shakeWrong && isSelected && !isKey ? 'animate-pyq-shake' : ''
                      } disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600`}
                    >
                      <span
                        className={`w-8 h-8 rounded-xl font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 transition-colors ${badgeClasses}`}
                      >
                        {revealKey && isKey ? (
                          <Check className="w-4 h-4 stroke-[2.5]" />
                        ) : checked && isSelected && !isKey ? (
                          <X className="w-4 h-4 stroke-[2.5]" />
                        ) : (
                          OPTION_LETTERS[oi] ?? String(oi + 1)
                        )}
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
                  htmlFor="numerical-answer"
                  className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2"
                >
                  Enter your numerical answer (±0.01 tolerance · +{plusMarks} / −{minusMarks} marking)
                </label>
                <div className="flex items-center gap-3">
                  <input
                    id="numerical-answer"
                    type="text"
                    inputMode="decimal"
                    disabled={checked}
                    value={numVal}
                    onChange={(e) => setNumVal(e.target.value)}
                    placeholder="e.g. 42 or 3.14"
                    className={`flex-1 min-h-[48px] px-4 rounded-xl border font-mono text-base font-semibold bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-white focus:outline-none transition-colors ${
                      checked
                        ? isCorrect
                          ? 'border-emerald-500'
                          : 'border-rose-500'
                        : 'border-slate-200 dark:border-slate-700 focus:border-blue-600'
                    }`}
                  />
                  {(checked || showKey) && (
                    <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
                      Key: {String(q.k)}
                    </div>
                  )}
                </div>

                {!checked && (
                  <div className="mt-4 grid grid-cols-4 gap-2 sm:max-w-xs">
                    {['7', '8', '9', 'BS', '4', '5', '6', '-', '1', '2', '3', '.', '0', 'CLR'].map(
                      (key) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => appendKeypad(key)}
                          className={`min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 font-mono text-sm font-semibold transition-colors cursor-pointer ${
                            key === 'CLR'
                              ? 'col-span-3 text-rose-600 dark:text-rose-400 bg-rose-50/50 dark:bg-rose-950/20 hover:bg-rose-100/70'
                              : key === 'BS'
                                ? 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700'
                                : 'text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-[#162038] hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {key === 'BS' ? '⌫' : key === 'CLR' ? 'Clear' : key}
                        </button>
                      ),
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Verdict & AI / Solution Action Row */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2.5">
            <div>
              {checked && (
                <div
                  data-testid="practice-verdict"
                  className={`inline-flex items-center gap-1.5 text-sm font-bold ${
                    isCorrect
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {isCorrect ? (
                    <>
                      <Check className="w-4 h-4 stroke-[2.5]" />
                      <span>Correct (+{plusMarks})</span>
                    </>
                  ) : (
                    <>
                      <X className="w-4 h-4 stroke-[2.5]" />
                      <span>
                        Incorrect (−{minusMarks}) · Key:{' '}
                        {q.t === 0 ? OPTION_LETTERS[correctKeyNum] ?? String(q.k) : String(q.k)}
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 ml-auto">
              {!checked && !showKey && (
                <button
                  type="button"
                  onClick={() => setShowKey(true)}
                  className="min-h-[38px] px-3 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Key</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleRequestHint}
                disabled={hintLoading || hints.length >= 3}
                className="min-h-[38px] px-3.5 rounded-xl border border-amber-400/50 bg-amber-50/80 dark:bg-amber-950/30 hover:bg-amber-100/80 dark:hover:bg-amber-950/50 text-amber-800 dark:text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {hintLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Lightbulb className="w-3.5 h-3.5" />
                )}
                <span>
                  {hints.length === 0
                    ? 'AI Hint'
                    : hints.length < 3
                      ? `Hint ${hints.length + 1}/3`
                      : 'All 3 Hints'}
                </span>
              </button>

              <button
                type="button"
                data-testid="practice-ai-solution-btn"
                onClick={() => void handleRequestAISolution()}
                disabled={aiLoading}
                className="min-h-[38px] px-3.5 rounded-xl bg-[#0F4C81] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap shadow-xs"
              >
                {aiLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : specialAccessUnlocked ? (
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-amber-300" />
                )}
                <span>AI Visual Solution</span>
              </button>

              {q.s && (
                <button
                  type="button"
                  onClick={() => setShowSolution((s) => !s)}
                  className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    showSolution
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-sky-300'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] text-slate-700 dark:text-slate-200 hover:border-blue-500'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>{showSolution ? 'Hide Official' : 'Official Sol'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Special Access Gate for Locked AI Visual Solution */}
          {showAiLockPrompt && !specialAccessUnlocked && (
            <div className="mt-4">
              <SpecialAccessGate
                title="AI Visual Solutions — Special Access Required"
                description="Unlock step-by-step Gemini visual solutions with custom SVG concept diagrams, voice narration, and 45-second JEE shortcuts using your Special Access code."
                onUnlocked={() => {
                  onUnlockSpecialAccess();
                  setShowAiLockPrompt(false);
                  void handleRequestAISolution(undefined, true);
                }}
                onGoToSettings={onGoToSettings}
              />
            </div>
          )}

          {/* Progressive AI Hints Panel */}
          {(hints.length > 0 || hintError) && (
            <div className="mt-4 rounded-2xl border border-amber-300/60 dark:border-amber-700/50 bg-amber-50/50 dark:bg-amber-950/20 p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold text-amber-800 dark:text-amber-300 inline-flex items-center gap-1.5">
                  <Lightbulb className="w-3.5 h-3.5" />
                  Progressive Step Hints
                </div>
                {hints.length < 3 && (
                  <button
                    type="button"
                    onClick={handleRequestHint}
                    disabled={hintLoading}
                    className="text-xs font-semibold text-amber-700 dark:text-amber-300 hover:underline cursor-pointer"
                  >
                    {hintLoading ? 'Loading...' : `Need Hint ${hints.length + 1}/3?`}
                  </button>
                )}
              </div>
              {hintError && (
                <div className="flex items-center justify-between gap-2 text-xs text-rose-600 dark:text-rose-400">
                  <span>{hintError}</span>
                  <button
                    type="button"
                    onClick={() => void handleRequestHint()}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Retry
                  </button>
                </div>
              )}
              <div className="space-y-2.5">
                {hints.map((h) => (
                  <div
                    key={h.level}
                    className="rounded-xl bg-white/90 dark:bg-[#11182B]/90 border border-amber-200/60 dark:border-amber-800/40 p-3"
                  >
                    <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 mb-1">
                      Level {h.level} ·{' '}
                      {h.level === 1
                        ? 'Concept Nudge'
                        : h.level === 2
                          ? 'Formula Setup'
                          : 'Guided Step'}
                    </div>
                    <AIMarkdown
                      content={h.text}
                      showVoiceControls
                      voiceEnabled={voiceEnabled}
                      onToggleVoice={onToggleVoice}
                      teacherId={subjectTeacherId}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* AI Visual Solution Box */}
          {(aiLoading || aiSolution || aiError) && (
            <div
              data-testid="practice-ai-solution-box"
              className="mt-4 rounded-2xl border border-blue-300/70 dark:border-sky-500/35 bg-white dark:bg-[#11182B] p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/70 dark:border-white/10">
                <div>
                  <div className="text-xs font-bold text-blue-700 dark:text-sky-400 inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    Visual AI Solution &amp; Concept Diagram
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {aiSettings.searchGrounding
                      ? 'Verified with Google Search grounding & SVG diagram'
                      : 'Direct STEM visual reasoning mode'}
                  </p>
                </div>
                {aiSolution && !aiLoading && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleRequestAISolution('simpler')}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-white/[0.06] hover:bg-blue-50 dark:hover:bg-blue-500/15 text-[11px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Wand2 className="w-3 h-3 text-blue-600" />
                      Simpler
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRequestAISolution('shortcut')}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-white/[0.06] hover:bg-blue-50 dark:hover:bg-blue-500/15 text-[11px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Zap className="w-3 h-3 text-amber-500" />
                      45s Shortcut
                    </button>
                  </div>
                )}
              </div>

              {aiLoading ? (
                <div className="py-8 flex items-center justify-center gap-3 text-sm text-slate-600 dark:text-slate-300">
                  <Loader2 className="w-5 h-5 text-blue-600 animate-spin" />
                  <span>Drawing concept diagram &amp; building step-by-step JEE solution...</span>
                </div>
              ) : aiError ? (
                <div className="flex items-center justify-between gap-3 text-xs text-rose-600 dark:text-rose-400">
                  <span>{aiError}</span>
                  <button
                    type="button"
                    onClick={() => void handleRequestAISolution()}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Retry
                  </button>
                </div>
              ) : (
                aiSolution && (
                  <AIMarkdown
                    content={aiSolution}
                    sources={aiSources}
                    showVoiceControls
                    voiceEnabled={voiceEnabled}
                    onToggleVoice={onToggleVoice}
                    teacherId={subjectTeacherId}
                  />
                )
              )}
            </div>
          )}

          {/* Official Solution Box */}
          {showSolution && q.s && (
            <div className="mt-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] p-5 sm:p-6">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-3">
                Official PYQ Solution
              </div>
              <div className="text-[15px] leading-[1.8] text-slate-800 dark:text-slate-200 overflow-x-auto">
                <MathContent html={q.s} />
              </div>
            </div>
          )}

          {/* In-App Web & NCERT Verification Panel */}
          {(webSearchLoading || webSearchResult || webSearchError) && (
            <div className="mt-4 rounded-2xl border border-emerald-300/70 dark:border-emerald-700/50 bg-white dark:bg-[#11182B] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70 dark:border-white/10">
                <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5" />
                  In-App NCERT &amp; Web Verification
                </div>
                {webSearchResult && (
                  <button
                    type="button"
                    onClick={() => setWebSearchResult(null)}
                    className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                  >
                    Close
                  </button>
                )}
              </div>
              {webSearchLoading ? (
                <div className="py-5 flex items-center justify-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                  <Loader2 className="w-4 h-4 text-emerald-500 animate-spin" />
                  <span>Verifying NCERT &amp; JEE Main references inside app...</span>
                </div>
              ) : webSearchError ? (
                <div className="flex items-center justify-between gap-2 text-xs text-rose-600 dark:text-rose-400">
                  <span>{webSearchError}</span>
                  <button
                    type="button"
                    onClick={() => void handleInAppWebSearch()}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Retry
                  </button>
                </div>
              ) : (
                webSearchResult && (
                  <AIMarkdown
                    content={webSearchResult.markdown}
                    sources={webSearchResult.sources}
                    showVoiceControls
                    voiceEnabled={voiceEnabled}
                    onToggleVoice={onToggleVoice}
                    teacherId={subjectTeacherId}
                  />
                )
              )}
            </div>
          )}

          {/* In-App Smart Research Bar (Zero Browser Redirects + Screen-to-Lens Snapshot) */}
          <div className="mt-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-[#FAF9F5] dark:bg-[#0D1426] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              In-App Tools (auto-copies Q):
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleCopyExternalPrompt()}
                className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#141E36] border border-slate-200 dark:border-white/10 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-500 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                {copiedPrompt ? (
                  <Check className="w-3 h-3 text-emerald-500" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                {copiedPrompt ? 'Copied Q' : 'Copy Q'}
              </button>
              <button
                type="button"
                disabled={webSearchLoading}
                onClick={() => void handleInAppWebSearch()}
                className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#141E36] border border-slate-200 dark:border-white/10 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:border-emerald-500 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <Globe className="w-3 h-3" />
                Web &amp; NCERT Verify
              </button>
              {onAskMentor && (
                <button
                  type="button"
                  onClick={() => void handleAskMentorInApp()}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#141E36] border border-slate-200 dark:border-white/10 text-[11px] font-semibold text-blue-700 dark:text-sky-300 hover:border-blue-500 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Bot className="w-3 h-3" />
                  Ask Faculty
                </button>
              )}
              <button
                type="button"
                onClick={handleScanQuestionInLens}
                className="px-2.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Camera className="w-3 h-3" />
                Scan Q in Lens
              </button>
            </div>
          </div>

          {/* Desktop Inline Action Bar */}
          <div className="hidden sm:flex items-center justify-between gap-3 mt-6 pt-5 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={goPrev}
              disabled={idx === 0}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] text-sm font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 disabled:opacity-40 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Previous</span>
            </button>

            <div className="flex items-center gap-2.5">
              {checked ? (
                <button
                  type="button"
                  onClick={handleTryAgain}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] text-sm font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Try Again</span>
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="practice-check-btn"
                  onClick={handleCheck}
                  disabled={!canCheck}
                  className="min-h-[44px] px-6 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  Check Answer
                </button>
              )}

              <button
                type="button"
                onClick={goNext}
                disabled={idx >= questions.length - 1}
                className={`min-h-[44px] px-5 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer ${
                  checked
                    ? 'bg-blue-700 hover:bg-blue-800 text-white'
                    : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] text-slate-700 dark:text-slate-200 hover:border-blue-500'
                }`}
              >
                <span>Next</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Inline Non-Obscuring Split-Screen Rough Pad Column */}
        {showScratchpad && (
          <ScratchpadDrawer
            open={showScratchpad}
            mode="split"
            onClose={() => setShowScratchpad(false)}
            questionLabel={`Q ${idx + 1} · ${q.chName}`}
          />
        )}
      </div>

      {/* Mobile Thumb-Zone Bottom Action Bar */}
      <div className="sm:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0D1322]/95 backdrop-blur-md px-3 pt-2.5 pb-safe">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={goPrev}
            disabled={idx === 0}
            aria-label="Previous question"
            className="min-h-[46px] min-w-[46px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#151E35] flex items-center justify-center text-slate-700 dark:text-slate-200 disabled:opacity-35"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          {checked ? (
            <>
              <button
                type="button"
                onClick={handleTryAgain}
                className="min-h-[46px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#151E35] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Retry</span>
              </button>
              <button
                type="button"
                onClick={goNext}
                disabled={idx >= questions.length - 1}
                className="flex-1 min-h-[46px] rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <span>Next Question</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleCheck}
                disabled={!canCheck}
                className="flex-1 min-h-[46px] rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white text-sm font-semibold"
              >
                Check Answer
              </button>
              <button
                type="button"
                onClick={goNext}
                disabled={idx >= questions.length - 1}
                aria-label="Next question"
                className="min-h-[46px] min-w-[46px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#151E35] flex items-center justify-center text-slate-700 dark:text-slate-200 disabled:opacity-35"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Animated Interactive Question Number Palette */}
      <AnimatePresence>
        {showPalette && (
          <motion.div
            initial={{opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            transition={{duration: 0.16}}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 p-0 sm:p-4"
            onClick={() => setShowPalette(false)}
          >
            <motion.div
              initial={{y: 44, scale: 0.96, opacity: 0}}
              animate={{y: 0, scale: 1, opacity: 1}}
              exit={{y: 30, scale: 0.96, opacity: 0}}
              transition={{type: 'spring', stiffness: 360, damping: 28}}
              className="w-full sm:max-w-xl max-h-[82vh] rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#11182B] border border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 sm:hidden" />
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-[#FAF9F5] dark:bg-[#0D1426]">
                <div>
                  <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                    Interactive Question Navigator
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {questions.length} questions · Session Score{' '}
                    <strong className="text-blue-700 dark:text-sky-400">
                      {sessionStats.score >= 0 ? `+${sessionStats.score}` : sessionStats.score}
                    </strong>{' '}
                    (+4 / −1)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPalette(false)}
                  aria-label="Close palette"
                  className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Filter Tabs */}
              <div className="px-4 py-2.5 flex items-center gap-1.5 overflow-x-auto border-b border-slate-100 dark:border-slate-800/80">
                {(
                  [
                    ['all', 'All'],
                    ['unattempted', 'Left'],
                    ['correct', 'Correct'],
                    ['wrong', 'Wrong'],
                    ['bookmarked', 'Saved'],
                  ] as Array<[PaletteFilter, string]>
                ).map(([fId, fLabel]) => (
                  <button
                    key={fId}
                    type="button"
                    onClick={() => setPaletteFilter(fId)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                      paletteFilter === fId
                        ? 'bg-blue-700 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {fLabel}
                  </button>
                ))}
              </div>

              {/* Hover / Focus Question Preview Strip */}
              <div className="px-5 py-2.5 bg-blue-50/60 dark:bg-blue-950/25 border-b border-slate-200/70 dark:border-slate-800 min-h-[44px] flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                <Clock className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span className="truncate">
                  {hoveredPaletteIdx !== null && questions[hoveredPaletteIdx]
                    ? `Q${hoveredPaletteIdx + 1} (${questions[hoveredPaletteIdx].y}): ${
                        questions[hoveredPaletteIdx].snip ||
                        extractPlainQuestionText(questions[hoveredPaletteIdx]).slice(0, 100)
                      }`
                    : `Currently viewing Q${idx + 1} · Hover or tap any tile to jump instantly`}
                </span>
              </div>

              {/* Interactive Animated Tile Grid */}
              <div className="p-4 sm:p-5 overflow-y-auto grid grid-cols-5 sm:grid-cols-8 gap-2">
                {questions.map((item, i) => {
                  const att = attempts[item.i];
                  const bm = Boolean(bookmarks[item.i]);
                  if (paletteFilter === 'unattempted' && att) return null;
                  if (paletteFilter === 'correct' && att?.f !== 'c') return null;
                  if (paletteFilter === 'wrong' && att?.f !== 'w') return null;
                  if (paletteFilter === 'bookmarked' && !bm) return null;

                  const isCurrent = i === idx;
                  let cls =
                    'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#162038] text-slate-700 dark:text-slate-300';
                  if (att?.f === 'c') {
                    cls =
                      'border-emerald-400/70 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300';
                  } else if (att?.f === 'w') {
                    cls =
                      'border-rose-400/70 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300';
                  }
                  if (isCurrent) {
                    cls += ' ring-2 ring-blue-600 ring-offset-1 dark:ring-offset-[#11182B]';
                  }
                  return (
                    <motion.button
                      key={item.i}
                      type="button"
                      whileHover={{scale: 1.07}}
                      whileTap={{scale: 0.94}}
                      onMouseEnter={() => setHoveredPaletteIdx(i)}
                      onFocus={() => setHoveredPaletteIdx(i)}
                      onClick={() => {
                        setIdx(i);
                        setShowPalette(false);
                      }}
                      className={`relative min-h-[44px] rounded-xl border font-mono text-xs font-bold tabular-nums flex items-center justify-center transition-colors cursor-pointer ${cls}`}
                    >
                      {i + 1}
                      {bm && (
                        <span
                          aria-hidden="true"
                          className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-amber-500"
                        />
                      )}
                    </motion.button>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Inline In-App AI Lens Quick-Scan Modal (Receives Question Screen Snapshot!) */}
      {showInlineLens && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 p-0 sm:p-4"
          onClick={() => setShowInlineLens(false)}
        >
          <div
            className="w-full sm:max-w-4xl max-h-[88vh] rounded-t-3xl sm:rounded-2xl bg-[#F6F5F0] dark:bg-[#090E1A] border border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322]">
              <div className="flex items-center gap-2">
                <ScanSearch className="w-4 h-4 text-blue-600" />
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  In-App Lens · Active Question Captured
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowInlineLens(false)}
                aria-label="Close AI Lens"
                className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-5 overflow-y-auto">
              <AILensView
                compact
                aiSettings={aiSettings}
                aiHistory={aiHistory}
                autoCopyOnSearch={modernPrefs.autoCopyOnSearch}
                voiceEnabled={voiceEnabled}
                onToggleVoice={onToggleVoice}
                specialAccessUnlocked={specialAccessUnlocked}
                onUnlockSpecialAccess={onUnlockSpecialAccess}
                onGoToSettings={onGoToSettings}
                initialSnapshot={lensSnapshot}
                onRecordAIHistory={onRecordAIHistory}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
