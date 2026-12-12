import type {
  AIHistoryEntry,
  AIServiceSettings,
  AttemptRecord,
  EnrichedQuestion,
  FontScale,
  LastSessionPointer,
  MockHistoryEntry,
  ModernPreferences,
  PYQIndex,
  ProgressState,
  QuestionNoteRecord,
  StudyGoalConfig,
  StudyTask,
  ThemeMode,
} from '../types';

const STORAGE_KEY = 'mdp1500.v1';
const THEME_KEY = 'jeePro.theme';
const FONT_KEY = 'jeePro.fontScale';
const AI_SETTINGS_KEY = 'jeecrush2.aiSettings';
const STUDY_GOAL_KEY = 'jeecrush2.studyGoal';
const STUDY_TASKS_KEY = 'jeecrush2.studyTasks';
const NOTES_KEY = 'jeecrush2.questionNotes';
const AI_HISTORY_KEY = 'jeecrush2.aiHistory';
const MODERN_PREFS_KEY = 'jeecrush2.modernPrefs';
const INTERNET_PYQS_KEY = 'jeecrush2.internetPyqs';

export function createEmptyProgress(): ProgressState {
  return {
    v: 1,
    att: {},
    bm: {},
    mockHistory: [],
  };
}

export function loadProgress(): ProgressState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyProgress();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return createEmptyProgress();
    const isPlain = (x: unknown): x is Record<string, unknown> =>
      Boolean(x) && typeof x === 'object' && !Array.isArray(x);
    return {
      v: 1,
      att: isPlain(parsed.att) ? (parsed.att as Record<string, AttemptRecord>) : {},
      bm: isPlain(parsed.bm) ? (parsed.bm as Record<string, 1>) : {},
      mockHistory: Array.isArray(parsed.mockHistory)
        ? (parsed.mockHistory as MockHistoryEntry[])
        : [],
      lastSession: isPlain(parsed.lastSession)
        ? (parsed.lastSession as unknown as LastSessionPointer)
        : undefined,
    };
  } catch {
    return createEmptyProgress();
  }
}

export function saveProgress(state: ProgressState): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function loadTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'amoled' || saved === 'sepia') {
      return saved;
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'dark';
  }
}

export function applyTheme(theme: ThemeMode): void {
  const root = document.documentElement;
  const isDarkVariant = theme === 'dark' || theme === 'amoled';
  root.classList.toggle('dark', isDarkVariant);
  root.classList.toggle('theme-amoled', theme === 'amoled');
  root.classList.toggle('theme-sepia', theme === 'sepia');
  root.dataset.theme = theme;
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore storage quota errors
  }
}

export function getDefaultModernPrefs(): ModernPreferences {
  return {
    autoCopyOnSearch: true,
    autoShowSolution: false,
    soundFeedback: true,
    showTimer: true,
    voiceEnabled: true,
  };
}

export function loadModernPrefs(): ModernPreferences {
  try {
    const raw = localStorage.getItem(MODERN_PREFS_KEY);
    if (!raw) return getDefaultModernPrefs();
    const parsed = JSON.parse(raw) as Partial<ModernPreferences>;
    return {
      autoCopyOnSearch:
        typeof parsed.autoCopyOnSearch === 'boolean' ? parsed.autoCopyOnSearch : true,
      autoShowSolution:
        typeof parsed.autoShowSolution === 'boolean' ? parsed.autoShowSolution : false,
      soundFeedback:
        typeof parsed.soundFeedback === 'boolean' ? parsed.soundFeedback : true,
      showTimer: typeof parsed.showTimer === 'boolean' ? parsed.showTimer : true,
      voiceEnabled: typeof parsed.voiceEnabled === 'boolean' ? parsed.voiceEnabled : true,
    };
  } catch {
    return getDefaultModernPrefs();
  }
}

export function saveModernPrefs(prefs: ModernPreferences): void {
  try {
    localStorage.setItem(MODERN_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export function loadSavedInternetPYQs(): EnrichedQuestion[] {
  try {
    const raw = localStorage.getItem(INTERNET_PYQS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed.slice(0, 120) as EnrichedQuestion[]) : [];
  } catch {
    return [];
  }
}

export function saveInternetPYQs(items: EnrichedQuestion[]): void {
  try {
    localStorage.setItem(INTERNET_PYQS_KEY, JSON.stringify(items.slice(0, 120)));
  } catch {
    // ignore
  }
}

export function loadFontScale(): FontScale {
  try {
    const saved = localStorage.getItem(FONT_KEY);
    if (saved === 'compact' || saved === 'standard' || saved === 'large') return saved;
  } catch {
    // ignore
  }
  return 'standard';
}

export function saveFontScale(scale: FontScale): void {
  try {
    localStorage.setItem(FONT_KEY, scale);
  } catch {
    // ignore
  }
}

export function getDefaultAISettings(): AIServiceSettings {
  return {
    searchGrounding: true,
    reasoningMode: 'fast',
    solutionStyle: 'exam_shortcut',
  };
}

export function loadAISettings(): AIServiceSettings {
  try {
    const raw = localStorage.getItem(AI_SETTINGS_KEY);
    if (!raw) return getDefaultAISettings();
    const parsed = JSON.parse(raw) as Partial<AIServiceSettings>;
    return {
      searchGrounding:
        typeof parsed.searchGrounding === 'boolean' ? parsed.searchGrounding : true,
      reasoningMode: parsed.reasoningMode === 'deep' ? 'deep' : 'fast',
      solutionStyle:
        parsed.solutionStyle === 'detailed_steps' || parsed.solutionStyle === 'concept_first'
          ? parsed.solutionStyle
          : 'exam_shortcut',
    };
  } catch {
    return getDefaultAISettings();
  }
}

export function saveAISettings(settings: AIServiceSettings): void {
  try {
    localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function getDefaultStudyGoal(): StudyGoalConfig {
  const nextYear = new Date().getFullYear() + 1;
  return {
    targetExam: `JEE Main ${nextYear} Session 1`,
    targetDate: `${nextYear}-01-22`,
    targetPercentile: '99.5%ile',
    dailyGoal: 25,
  };
}

export function loadStudyGoal(): StudyGoalConfig {
  try {
    const raw = localStorage.getItem(STUDY_GOAL_KEY);
    if (!raw) return getDefaultStudyGoal();
    const parsed = JSON.parse(raw) as Partial<StudyGoalConfig>;
    const def = getDefaultStudyGoal();
    return {
      targetExam: String(parsed.targetExam || def.targetExam).slice(0, 80),
      targetDate: String(parsed.targetDate || def.targetDate).slice(0, 20),
      targetPercentile: String(parsed.targetPercentile || def.targetPercentile).slice(0, 20),
      dailyGoal: Math.min(300, Math.max(1, Number(parsed.dailyGoal) || def.dailyGoal)),
    };
  } catch {
    return getDefaultStudyGoal();
  }
}

export function saveStudyGoal(goal: StudyGoalConfig): void {
  try {
    localStorage.setItem(STUDY_GOAL_KEY, JSON.stringify(goal));
  } catch {
    // ignore
  }
}

export function loadStudyTasks(): StudyTask[] {
  try {
    const raw = localStorage.getItem(STUDY_TASKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 80) as StudyTask[];
  } catch {
    return [];
  }
}

export function saveStudyTasks(tasks: StudyTask[]): void {
  try {
    localStorage.setItem(STUDY_TASKS_KEY, JSON.stringify(tasks.slice(0, 80)));
  } catch {
    // ignore
  }
}

export function loadQuestionNotes(): Record<string, QuestionNoteRecord> {
  try {
    const raw = localStorage.getItem(NOTES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, QuestionNoteRecord>;
  } catch {
    return {};
  }
}

export function saveQuestionNotes(notes: Record<string, QuestionNoteRecord>): void {
  try {
    localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
  } catch {
    // ignore
  }
}

export function loadAIHistory(): AIHistoryEntry[] {
  try {
    const raw = localStorage.getItem(AI_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 30) as AIHistoryEntry[];
  } catch {
    return [];
  }
}

export function saveAIHistory(entries: AIHistoryEntry[]): void {
  try {
    localStorage.setItem(AI_HISTORY_KEY, JSON.stringify(entries.slice(0, 30)));
  } catch {
    // ignore
  }
}

export function exportProgressJson(state: ProgressState): void {
  const payload = {
    app: 'must-do-1500-pyq',
    version: 1,
    exportedAt: new Date().toISOString(),
    progress: state,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `jeecrush-2-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 500);
}

export function parseBackupFile(
  rawText: string,
  index: PYQIndex,
):
  | {ok: true; state: ProgressState; attemptCount: number; bookmarkCount: number}
  | {ok: false; error: string} {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {ok: false, error: 'File is not valid JSON.'};
  }
  if (
    !parsed ||
    parsed.app !== 'must-do-1500-pyq' ||
    !parsed.progress ||
    typeof parsed.progress !== 'object'
  ) {
    return {ok: false, error: 'Not a valid JEECRUSH / Must-Do 1500 PYQ backup file.'};
  }

  const prog = parsed.progress as Record<string, unknown>;
  const rawAtt =
    prog.att && typeof prog.att === 'object' && !Array.isArray(prog.att)
      ? (prog.att as Record<string, unknown>)
      : {};
  const rawBm =
    prog.bm && typeof prog.bm === 'object' && !Array.isArray(prog.bm)
      ? (prog.bm as Record<string, unknown>)
      : {};

  const validAtt: Record<string, AttemptRecord> = {};
  for (const [uid, val] of Object.entries(rawAtt)) {
    if (!index.qMeta[uid]) continue;
    if (val && typeof val === 'object') {
      const rec = val as Partial<AttemptRecord>;
      if (rec.f === 'c' || rec.f === 'w') {
        validAtt[uid] = {
          f: rec.f,
          r: String(rec.r ?? ''),
          n: Number(rec.n) || 1,
          s: Number(rec.s) || 0,
          d: Number(rec.d) || Date.now(),
          l: rec.l === 'c' || rec.l === 'w' ? rec.l : undefined,
        };
      }
    }
  }

  const validBm: Record<string, 1> = {};
  for (const [uid, val] of Object.entries(rawBm)) {
    if (index.qMeta[uid] && val) validBm[uid] = 1;
  }

  const mockHistory = Array.isArray(prog.mockHistory)
    ? (prog.mockHistory as MockHistoryEntry[])
    : [];
  const state: ProgressState = {
    v: 1,
    att: validAtt,
    bm: validBm,
    mockHistory,
  };

  return {
    ok: true,
    state,
    attemptCount: Object.keys(validAtt).length,
    bookmarkCount: Object.keys(validBm).length,
  };
}

export function computeUidStats(uids: string[], att: Record<string, AttemptRecord>) {
  let attempted = 0;
  let correct = 0;
  for (const uid of uids) {
    const rec = att[uid];
    if (rec) {
      attempted++;
      if (rec.f === 'c') correct++;
    }
  }
  const wrong = attempted - correct;
  const accuracy = attempted > 0 ? Math.round((100 * correct) / attempted) : 0;
  return {total: uids.length, attempted, correct, wrong, accuracy};
}

export function computeDailyActivity(att: Record<string, AttemptRecord>, days = 14) {
  const byDay = new Map<string, {total: number; correct: number}>();
  const toKey = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  for (const rec of Object.values(att)) {
    if (!rec.d) continue;
    const key = toKey(new Date(rec.d));
    const cur = byDay.get(key) || {total: 0, correct: 0};
    cur.total++;
    if (rec.f === 'c') cur.correct++;
    byDay.set(key, cur);
  }

  let streak = 0;
  const cursor = new Date();
  cursor.setHours(0, 0, 0, 0);
  if (!byDay.has(toKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (byDay.has(toKey(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }

  const series: Array<{dateKey: string; label: string; total: number; correct: number}> = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = toKey(d);
    const val = byDay.get(key) || {total: 0, correct: 0};
    series.push({
      dateKey: key,
      label: d.toLocaleDateString(undefined, {month: 'short', day: 'numeric'}),
      total: val.total,
      correct: val.correct,
    });
  }

  const todayCount = byDay.get(toKey(today))?.total ?? 0;
  return {streak, todayCount, series};
}
