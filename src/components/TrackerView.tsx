import React, {useEffect, useMemo, useState} from 'react';
import {
  Calendar,
  Check,
  Flame,
  Loader2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import {requestAIStudyPlan} from '../lib/aiClient';
import {VISUAL_ASSETS} from '../lib/assets';
import type {StudyGoalConfig, StudyTask, SubjectKey} from '../types';
import {VisualBanner} from './VisualBanner';

interface TrackerViewProps {
  studyGoal: StudyGoalConfig;
  tasks: StudyTask[];
  todayCount: number;
  streak: number;
  weakChapters: string[];
  mistakeCount: number;
  bookmarkCount: number;
  onUpdateStudyGoal: (next: StudyGoalConfig) => void;
  onAddTask: (task: StudyTask) => void;
  onAddTasksBatch: (tasks: StudyTask[]) => void;
  onToggleTask: (taskId: string) => void;
  onDeleteTask: (taskId: string) => void;
  onOpenMistakes: () => void;
  onOpenSaved: () => void;
  onToast: (msg: string, tone?: 'ok' | 'bad' | 'neutral') => void;
}

const SUB_LABELS: Record<SubjectKey | 'all', string> = {
  all: 'All PCM',
  ph: 'Physics',
  ch: 'Chemistry',
  ma: 'Maths',
};

export const TrackerView: React.FC<TrackerViewProps> = ({
  studyGoal,
  tasks,
  todayCount,
  streak,
  weakChapters,
  mistakeCount,
  bookmarkCount,
  onUpdateStudyGoal,
  onAddTask,
  onAddTasksBatch,
  onToggleTask,
  onDeleteTask,
  onOpenMistakes,
  onOpenSaved,
  onToast,
}) => {
  // Editable goal state
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalDraft, setGoalDraft] = useState<StudyGoalConfig>(studyGoal);

  useEffect(() => {
    setGoalDraft(studyGoal);
  }, [studyGoal]);

  // Task composer state
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState<SubjectKey | 'all'>('ph');
  const [chapter, setChapter] = useState('');
  const [dueDate, setDueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [priority, setPriority] = useState<StudyTask['priority']>('high');
  const [taskFilter, setTaskFilter] = useState<'all' | 'pending' | 'done'>('all');

  // AI 7-Day Plan state
  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

  // Built-in Pomodoro Focus Timer
  const [pomoPreset, setPomoPreset] = useState<'25/5' | '50/10'>('25/5');
  const [pomoPhase, setPomoPhase] = useState<'focus' | 'break'>('focus');
  const [pomoSec, setPomoSec] = useState(25 * 60);
  const [pomoRunning, setPomoRunning] = useState(false);

  useEffect(() => {
    if (!pomoRunning) return;
    const handle = window.setInterval(() => {
      setPomoSec((prev) => {
        if (prev <= 1) {
          setPomoRunning(false);
          const nextPhase = pomoPhase === 'focus' ? 'break' : 'focus';
          setPomoPhase(nextPhase);
          const mins =
            pomoPreset === '25/5'
              ? nextPhase === 'focus'
                ? 25
                : 5
              : nextPhase === 'focus'
                ? 50
                : 10;
          onToast(
            nextPhase === 'break'
              ? 'Focus block finished! Time for a short break.'
              : 'Break over! Ready for next focus sprint.',
            'ok',
          );
          return mins * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(handle);
  }, [pomoRunning, pomoPhase, pomoPreset, onToast]);

  const switchPomoPreset = (preset: '25/5' | '50/10') => {
    setPomoPreset(preset);
    setPomoPhase('focus');
    setPomoRunning(false);
    setPomoSec(preset === '25/5' ? 25 * 60 : 50 * 60);
  };

  const resetPomo = () => {
    setPomoRunning(false);
    const mins =
      pomoPreset === '25/5'
        ? pomoPhase === 'focus'
          ? 25
          : 5
        : pomoPhase === 'focus'
          ? 50
          : 10;
    setPomoSec(mins * 60);
  };

  const daysLeft = useMemo(() => {
    const target = new Date(studyGoal.targetDate).getTime();
    if (Number.isNaN(target)) return null;
    const diff = Math.ceil((target - Date.now()) / (1000 * 60 * 60 * 24));
    return Math.max(0, diff);
  }, [studyGoal.targetDate]);

  const goalPct = Math.min(100, Math.round((100 * todayCount) / Math.max(1, studyGoal.dailyGoal)));

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (taskFilter === 'pending') return !t.completed;
      if (taskFilter === 'done') return t.completed;
      return true;
    });
  }, [tasks, taskFilter]);

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = title.trim();
    if (!cleaned) return;
    const newTask: StudyTask = {
      id: `task_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: cleaned,
      subject,
      chapter: chapter.trim(),
      dueDate,
      priority,
      completed: false,
      createdAt: Date.now(),
    };
    onAddTask(newTask);
    setTitle('');
    setChapter('');
    onToast('Study task added to tracker', 'ok');
  };

  const handleGenerateAIPlan = async () => {
    if (generatingPlan) return;
    setGeneratingPlan(true);
    setPlanError(null);
    try {
      const res = await requestAIStudyPlan({
        targetExam: studyGoal.targetExam,
        targetDate: studyGoal.targetDate,
        dailyGoal: studyGoal.dailyGoal,
        weakChapters,
      });
      const baseMs = Date.now();
      const generated: StudyTask[] = res.tasks.map((t, i) => {
        const d = new Date(baseMs + (t.dueOffsetDays || i + 1) * 86400000);
        return {
          id: `aiplan_${baseMs}_${i}`,
          title: t.title,
          subject: t.subject,
          chapter: t.chapter,
          dueDate: d.toISOString().slice(0, 10),
          priority: t.priority,
          completed: false,
          createdAt: baseMs + i,
        };
      });
      onAddTasksBatch(generated);
      onToast(`Generated ${generated.length} AI study plan tasks`, 'ok');
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'Failed to generate AI study plan.');
    } finally {
      setGeneratingPlan(false);
    }
  };

  const formatPomo = (s: number) => {
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-6">
      {/* Bespoke Study Tracker Banner */}
      <VisualBanner
        src={VISUAL_ASSETS.studyTracker}
        alt="JEE CRUSH Study Tracker and Revision Planner"
        fallbackGradient="from-slate-950 via-indigo-950 to-emerald-950"
        className="p-5 sm:p-6"
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-300">
              JEE CRUSH ♥️ · Daily Discipline Engine
            </p>
            <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-white tracking-tight mt-1">
              Study Tracker &amp; Revision Plan
            </h1>
            <p className="text-xs sm:text-sm text-slate-200/90 mt-1">
              Target: <strong className="text-white">{studyGoal.targetExam}</strong> · Goal{' '}
              <strong className="text-white">{studyGoal.targetPercentile}</strong>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="px-4 py-2 rounded-xl bg-black/35 backdrop-blur-md border border-white/15 text-center min-w-[92px]">
              <div className="font-display font-extrabold text-xl text-indigo-300 tabular-nums">
                {daysLeft !== null ? `${daysLeft}d` : '—'}
              </div>
              <div className="text-[11px] text-slate-300">To Exam</div>
            </div>
            <div className="px-4 py-2 rounded-xl bg-black/35 backdrop-blur-md border border-white/15 text-center min-w-[92px]">
              <div className="font-display font-extrabold text-xl text-amber-300 tabular-nums inline-flex items-center gap-1">
                <Flame className="w-4 h-4" />
                {streak}d
              </div>
              <div className="text-[11px] text-slate-300">Streak</div>
            </div>
            <button
              type="button"
              onClick={() => setEditingGoal((v) => !v)}
              className="min-h-[42px] px-3.5 rounded-xl bg-white/14 hover:bg-white/22 border border-white/20 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
            >
              {editingGoal ? 'Cancel' : 'Edit Target'}
            </button>
          </div>
        </div>
      </VisualBanner>

      {/* Today's PYQ Goal Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] p-5 sm:p-6">
        <div className="flex items-center justify-between text-xs mb-2">
          <span className="font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
            <Target className="w-3.5 h-3.5 text-indigo-500" />
            Today&apos;s PYQ Target
          </span>
          <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
            {todayCount} / {studyGoal.dailyGoal} Qs ({goalPct}%)
          </span>
        </div>
        <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-indigo-600 dark:bg-indigo-400 transition-all duration-300"
            style={{width: `${goalPct}%`}}
          />
        </div>

        {/* Inline Target Goal Editor */}
        {editingGoal && (
          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Exam Name</label>
              <input
                type="text"
                value={goalDraft.targetExam}
                onChange={(e) => setGoalDraft((g) => ({...g, targetExam: e.target.value}))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Exam Date</label>
              <input
                type="date"
                value={goalDraft.targetDate}
                onChange={(e) => setGoalDraft((g) => ({...g, targetDate: e.target.value}))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Target %ile</label>
              <input
                type="text"
                value={goalDraft.targetPercentile}
                onChange={(e) => setGoalDraft((g) => ({...g, targetPercentile: e.target.value}))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Daily Qs Goal</label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={5}
                  max={200}
                  value={goalDraft.dailyGoal}
                  onChange={(e) =>
                    setGoalDraft((g) => ({
                      ...g,
                      dailyGoal: Math.min(200, Math.max(5, Number(e.target.value) || 25)),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] text-xs text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    onUpdateStudyGoal(goalDraft);
                    setEditingGoal(false);
                    onToast('Study target updated', 'ok');
                  }}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Main 2-Column Layout: Tasks Left, Pomodoro + Revision Queue Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Study Plan Tasks */}
        <div className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-base text-slate-900 dark:text-white">
                Revision Tasks &amp; Chapter Checklist
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tasks.filter((t) => t.completed).length} of {tasks.length} completed
              </p>
            </div>

            <button
              type="button"
              disabled={generatingPlan}
              onClick={() => void handleGenerateAIPlan()}
              className="min-h-[40px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {generatingPlan ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{generatingPlan ? 'Building Plan...' : 'Generate AI 7-Day Plan'}</span>
            </button>
          </div>

          {planError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-600 dark:text-rose-300">
              {planError}
            </div>
          )}

          {/* Add Task Form */}
          <form onSubmit={handleCreateTask} className="space-y-2.5 p-3.5 rounded-xl bg-slate-50 dark:bg-[#0C1222] border border-slate-200/80 dark:border-slate-800">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Add a revision task (e.g. Solve 25 Electrostatics Top 1500 PYQs)"
                className="flex-1 min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11182B] text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                disabled={!title.trim()}
                className="min-h-[40px] px-4 rounded-xl bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Add Task
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <select
                aria-label="Task subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value as SubjectKey | 'all')}
                className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11182B] text-xs text-slate-700 dark:text-slate-200"
              >
                <option value="ph">Physics</option>
                <option value="ch">Chemistry</option>
                <option value="ma">Maths</option>
                <option value="all">All PCM</option>
              </select>
              <input
                type="text"
                value={chapter}
                onChange={(e) => setChapter(e.target.value)}
                placeholder="Chapter (optional)"
                className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11182B] text-xs text-slate-900 dark:text-white placeholder:text-slate-400"
              />
              <input
                type="date"
                aria-label="Due date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11182B] text-xs text-slate-700 dark:text-slate-200"
              />
              <select
                aria-label="Task priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as StudyTask['priority'])}
                className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11182B] text-xs text-slate-700 dark:text-slate-200"
              >
                <option value="high">High Priority</option>
                <option value="medium">Medium Priority</option>
                <option value="low">Low Priority</option>
              </select>
            </div>
          </form>

          {/* Filter Strip */}
          <div className="flex items-center gap-1.5">
            {(['all', 'pending', 'done'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setTaskFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                  taskFilter === f
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-white/[0.05] text-slate-600 dark:text-slate-300'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          {/* Task List */}
          {filteredTasks.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No tasks here yet. Add your own target above or click &ldquo;Generate AI 7-Day Plan&rdquo; to auto-build a schedule from your weak chapters.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredTasks.map((t) => (
                <div
                  key={t.id}
                  className="py-3 flex items-start justify-between gap-3 group"
                >
                  <button
                    type="button"
                    onClick={() => onToggleTask(t.id)}
                    className="flex items-start gap-3 text-left flex-1 min-w-0 cursor-pointer"
                  >
                    <span
                      className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                        t.completed
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-slate-300 dark:border-slate-600 hover:border-indigo-500'
                      }`}
                    >
                      {t.completed && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-sm font-semibold ${
                          t.completed
                            ? 'line-through text-slate-400 dark:text-slate-500'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {t.title}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-medium text-indigo-600 dark:text-indigo-400">
                          {SUB_LABELS[t.subject]}
                        </span>
                        {t.chapter && (
                          <>
                            <span>·</span>
                            <span>{t.chapter}</span>
                          </>
                        )}
                        {t.dueDate && (
                          <>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Calendar className="w-3 h-3" />
                              {t.dueDate}
                            </span>
                          </>
                        )}
                        <span>·</span>
                        <span
                          className={
                            t.priority === 'high'
                              ? 'text-rose-600 dark:text-rose-400 font-semibold'
                              : t.priority === 'medium'
                                ? 'text-amber-600 dark:text-amber-400 font-medium'
                                : 'text-slate-500'
                          }
                        >
                          {t.priority}
                        </span>
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteTask(t.id)}
                    aria-label="Delete task"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Column: Pomodoro Timer + Spaced Repetition Queue */}
        <div className="lg:col-span-4 space-y-5">
          {/* Pomodoro Focus Timer */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-sm text-slate-900 dark:text-white">
                Pomodoro Focus Timer
              </h2>
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#0B1120]">
                {(['25/5', '50/10'] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => switchPomoPreset(preset)}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                      pomoPreset === preset
                        ? 'bg-white dark:bg-indigo-600 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="py-4 text-center rounded-xl bg-slate-50 dark:bg-[#0B1120] border border-slate-200/70 dark:border-slate-800">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                {pomoPhase === 'focus' ? 'Deep JEE Focus' : 'Recovery Break'}
              </div>
              <div className="font-mono font-extrabold text-4xl text-slate-900 dark:text-white mt-1 tabular-nums">
                {formatPomo(pomoSec)}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPomoRunning((r) => !r)}
                className="flex-1 min-h-[42px] rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {pomoRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                {pomoRunning ? 'Pause' : 'Start Focus'}
              </button>
              <button
                type="button"
                onClick={resetPomo}
                aria-label="Reset timer"
                className="min-h-[42px] min-w-[42px] rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:border-indigo-500 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Spaced Repetition Revision Queue */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] p-5 space-y-3">
            <h2 className="font-display font-bold text-sm text-slate-900 dark:text-white">
              Spaced Revision Queue
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Re-attempting mistakes and bookmarked traps is the highest-ROI habit for JEE Main rank jumps.
            </p>
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={onOpenMistakes}
                className="w-full px-3.5 py-3 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/50 dark:bg-rose-950/20 hover:border-rose-400 text-left flex items-center justify-between cursor-pointer"
              >
                <div>
                  <div className="text-xs font-bold text-rose-700 dark:text-rose-300">
                    Mistake Notebook
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Re-solve incorrect PYQs
                  </div>
                </div>
                <span className="font-mono text-sm font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                  {mistakeCount}
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenSaved}
                className="w-full px-3.5 py-3 rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20 hover:border-amber-400 text-left flex items-center justify-between cursor-pointer"
              >
                <div>
                  <div className="text-xs font-bold text-amber-700 dark:text-amber-300">
                    Bookmarked Questions
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Starred high-yield models
                  </div>
                </div>
                <span className="font-mono text-sm font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                  {bookmarkCount}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
