export type SubjectKey = 'ph' | 'ch' | 'ma';
export type DifficultyCode = 0 | 1 | 2; // 0 = Easy, 1 = Medium, 2 = Hard
export type QuestionTypeCode = 0 | 1; // 0 = MCQ, 1 = Numerical
export type FontScale = 'compact' | 'standard' | 'large';
export type ThemeMode = 'light' | 'dark' | 'amoled' | 'sepia';

export type BankMode = 'top1500' | 'ordinary2021_2026' | 'model_based';

export type ModelArchetype =
  | 'diagram_graph'
  | 'match_list'
  | 'statement_assertion'
  | 'numerical_calc'
  | 'core_concept';

export type MistakeTag =
  | 'none'
  | 'concept_gap'
  | 'silly_mistake'
  | 'formula_forgot'
  | 'time_pressure';

export type TeacherId = 'tom' | 'physics' | 'chemistry' | 'maths';

export type TomActionType =
  | 'navigate'
  | 'theme'
  | 'font'
  | 'voice'
  | 'open_chapter'
  | 'open_rough'
  | 'open_lens'
  | 'add_task'
  | 'start_mock';

export interface TomAction {
  type: TomActionType;
  value?: string;
  label?: string;
}

export interface LensSnapshotPayload {
  dataUrl: string;
  base64: string;
  mimeType: string;
  label: string;
  questionText?: string;
}

export interface PracticeSessionAttempt {
  uid: string;
  ok: boolean;
  sec: number;
  marksDelta: number;
  topic: string;
  diff: DifficultyCode;
  type: QuestionTypeCode;
  year: number;
}

export interface QuestionRecord {
  i: string; // uid
  t: QuestionTypeCode;
  q: string; // html/mathml/latex question stem
  o: string[]; // MCQ options (empty for numerical)
  k: number | string; // answer key (0-3 for MCQ, string/num for numerical)
  s: string; // solution html
  y: number; // year
  p: string; // paper/shift string
  d: DifficultyCode;
  m: [number, number]; // [plusMarks, minusMarks]
  snip?: string;
}

export interface EnrichedQuestion extends QuestionRecord {
  subKey: SubjectKey;
  subName: string;
  chId: string;
  chName: string;
}

export interface ChapterIndex {
  id: string; // e.g. "ph_0"
  origId: string; // e.g. "ph:0"
  subKey: SubjectKey;
  name: string;
  count: number;
  uids: string[];
}

export interface SubjectIndex {
  k: SubjectKey;
  n: string;
  short: string;
  total: number;
  chs: ChapterIndex[];
}

// Tuple: [subIdx, chIdx, year, diffCode, typeCode]
export type QuestionMetaTuple = [number, number, number, DifficultyCode, QuestionTypeCode];

export interface PYQIndex {
  version: number;
  totalQuestions: number;
  years: number[];
  subjects: SubjectIndex[];
  qMeta: Record<string, QuestionMetaTuple>;
}

export interface AttemptRecord {
  f: 'c' | 'w'; // first attempt outcome: correct | wrong
  r: string; // user response
  n: number; // total attempts
  s: number; // seconds spent
  d: number; // timestamp ms
  l?: 'c' | 'w'; // latest attempt outcome
}

export interface MockHistoryEntry {
  id: string;
  date: number;
  title: string;
  score: number;
  maxScore: number;
  correct: number;
  wrong: number;
  unattempted: number;
  total: number;
  durationSec: number;
  spentSec: number;
}

export interface LastSessionPointer {
  chId: string;
  chName: string;
  subKey: SubjectKey;
  uid: string;
  indexInChapter: number;
  updatedAt: number;
}

export interface ProgressState {
  v: 1;
  att: Record<string, AttemptRecord>;
  bm: Record<string, 1>;
  mockHistory?: MockHistoryEntry[];
  lastSession?: LastSessionPointer;
}

export interface ListFilters {
  year: string;
  type: '' | '0' | '1';
  diff: '' | '0' | '1' | '2';
  status: '' | 'u' | 'c' | 'w';
  sort: 'def' | 'new' | 'old';
  search: string;
  topic: string;
  model: '' | ModelArchetype;
  bankMode: BankMode | 'all';
}

export type MainTab =
  | 'subjects'
  | 'web_pyqs'
  | 'mock'
  | 'lens'
  | 'assistant'
  | 'tracker'
  | 'saved'
  | 'mistakes'
  | 'stats'
  | 'settings';

export interface MockTestConfig {
  mode: 'chapter' | 'full' | 'examprepkaro';
  subjects: SubjectKey[];
  chapterIds: string[];
  bankMode: BankMode | 'all';
  count: number;
  durationMin: number;
  difficulty: 'all' | DifficultyCode;
  unattemptedOnly: boolean;
}

export interface AIServiceSettings {
  searchGrounding: boolean;
  reasoningMode: 'fast' | 'deep';
  solutionStyle: 'exam_shortcut' | 'detailed_steps' | 'concept_first';
}

export interface ModernPreferences {
  autoCopyOnSearch: boolean;
  autoShowSolution: boolean;
  soundFeedback: boolean;
  showTimer: boolean;
  voiceEnabled: boolean;
}

export interface StudyGoalConfig {
  targetExam: string;
  targetDate: string;
  targetPercentile: string;
  dailyGoal: number;
}

export interface StudyTask {
  id: string;
  title: string;
  subject: SubjectKey | 'all';
  chapter: string;
  dueDate: string;
  priority: 'high' | 'medium' | 'low';
  completed: boolean;
  createdAt: number;
}

export interface QuestionNoteRecord {
  questionUid: string;
  note: string;
  mistakeTag: MistakeTag;
  updatedAt: number;
}

export interface AIHistoryEntry {
  id: string;
  kind: 'solve' | 'hint' | 'lens' | 'assistant';
  title: string;
  summary: string;
  createdAt: number;
}

export interface WebSource {
  title: string;
  url: string;
}

export interface TopicDefinition {
  id: string;
  label: string;
  keywords: string[];
}
