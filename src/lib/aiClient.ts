import type {
  AIServiceSettings,
  DifficultyCode,
  EnrichedQuestion,
  StudyTask,
  SubjectKey,
  TeacherId,
  TomAction,
  WebSource,
} from '../types';
import {sanitizeAiAnswer} from './aiSanitizer';
import {extractPlainQuestionText, formatOfficialAnswer} from './questionClassifier';

export interface AISolutionResponse {
  markdown: string;
  sources: WebSource[];
  model: string;
  actions?: TomAction[];
  teacherId?: TeacherId;
}

export interface AIHintResponse {
  hint: string;
  level: 1 | 2 | 3;
  model: string;
}

export interface AILensResponse {
  markdown: string;
  sources: WebSource[];
  model: string;
}

export interface AIAssistantMessage {
  role: 'user' | 'assistant';
  text: string;
  sources?: WebSource[];
  actions?: TomAction[];
  teacherId?: TeacherId;
  timestamp?: number;
}

export interface AIHealthStatus {
  ok: boolean;
  geminiConfigured: boolean;
  model: string;
  fallbackModel?: string;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as {error?: string} & T;
  if (!res.ok) {
    throw new Error(data.error || `AI request failed (${res.status})`);
  }
  const rec = data as Record<string, unknown>;
  if (typeof rec.markdown === 'string') rec.markdown = sanitizeAiAnswer(rec.markdown);
  if (typeof rec.reply === 'string') rec.reply = sanitizeAiAnswer(rec.reply);
  if (typeof rec.hint === 'string') rec.hint = sanitizeAiAnswer(rec.hint);
  return data;
}

export async function copyTextSafe(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export async function fetchAIHealth(): Promise<AIHealthStatus> {
  const res = await fetch('/api/health');
  if (!res.ok) {
    return {ok: false, geminiConfigured: false, model: 'gemini-4-hydrogen'};
  }
  return (await res.json()) as AIHealthStatus;
}

export async function requestAISolution(params: {
  question: EnrichedQuestion;
  topicLabel?: string;
  settings: AIServiceSettings;
  followUp?: 'simpler' | 'shortcut' | null;
}): Promise<AISolutionResponse> {
  const {question, topicLabel, settings, followUp} = params;
  return postJson<AISolutionResponse>('/api/ai/solve', {
    questionText: extractPlainQuestionText(question),
    options: question.o,
    subject: question.subName,
    chapter: question.chName,
    topic: topicLabel || '',
    year: question.y,
    officialAnswer: formatOfficialAnswer(question),
    searchGrounding: settings.searchGrounding,
    reasoningMode: settings.reasoningMode,
    solutionStyle: settings.solutionStyle,
    followUp: followUp || null,
  });
}

export async function requestAIHint(params: {
  question: EnrichedQuestion;
  level: 1 | 2 | 3;
}): Promise<AIHintResponse> {
  const {question, level} = params;
  return postJson<AIHintResponse>('/api/ai/hint', {
    questionText: extractPlainQuestionText(question),
    options: question.o,
    subject: question.subName,
    chapter: question.chName,
    level,
  });
}

export async function requestAILensSolve(params: {
  imageBase64: string;
  mimeType: string;
  prompt?: string;
  mode: 'solve' | 'hint' | 'concept';
  searchGrounding: boolean;
}): Promise<AILensResponse> {
  return postJson<AILensResponse>('/api/ai/lens', params);
}

export async function requestAIAssistantReply(params: {
  messages: Array<{role: 'user' | 'assistant'; text: string}>;
  teacherId?: TeacherId;
  context?: {
    targetExam?: string;
    totalAttempted?: number;
    accuracy?: number;
    weakChapters?: string[];
    activeTab?: string;
    activeChapter?: string;
    activeQuestionSnippet?: string;
  };
  settings: AIServiceSettings;
}): Promise<AISolutionResponse> {
  return postJson<AISolutionResponse>('/api/ai/assistant', {
    messages: params.messages,
    teacherId: params.teacherId || 'tom',
    context: params.context,
    searchGrounding: params.settings.searchGrounding,
    reasoningMode: params.settings.reasoningMode,
  });
}

export async function requestAIStudyPlan(params: {
  targetExam: string;
  targetDate: string;
  dailyGoal: number;
  weakChapters: string[];
}): Promise<{
  tasks: Array<{
    title: string;
    subject: SubjectKey | 'all';
    chapter: string;
    dueOffsetDays: number;
    priority: StudyTask['priority'];
  }>;
  model: string;
}> {
  return postJson('/api/ai/study-plan', params);
}

export async function requestInAppWebSearch(params: {
  query: string;
  subject?: string;
  chapter?: string;
  mode?: 'web_verify' | 'pyq_patterns' | 'ncert';
}): Promise<AISolutionResponse> {
  return postJson<AISolutionResponse>('/api/ai/web-search', params);
}

export async function requestPracticeReview(params: {
  chapterName: string;
  subject: string;
  totalTimeSec: number;
  score: number;
  maxScore: number;
  correctCount: number;
  wrongCount: number;
  skippedCount: number;
  weakTopics: Array<{topic: string; wrong: number; total: number}>;
}): Promise<{markdown: string; model: string}> {
  return postJson('/api/ai/practice-review', params);
}

export async function requestTopicVisual(params: {
  subject: string;
  chapter: string;
  topic: string;
}): Promise<{markdown: string; model: string}> {
  return postJson('/api/ai/topic-visual', params);
}

interface RawFetchedPYQ {
  subKey?: string;
  chapterName?: string;
  questionText: string;
  isNumerical: boolean;
  options: string[];
  correctOptionIndex: number;
  numericAnswer: string;
  solution: string;
  year?: number;
  shiftLabel: string;
  difficulty: number;
}

export async function requestInternetPYQs(params: {
  subKey: SubjectKey;
  subName: string;
  chId: string;
  chapterName: string;
  year: string;
  topic?: string;
  count?: number;
}): Promise<{questions: EnrichedQuestion[]; model: string}> {
  const data = await postJson<{questions: RawFetchedPYQ[]; model: string}>('/api/ai/pyq-fetch', {
    subKey: params.subKey,
    chapterName: params.chapterName,
    year: params.year,
    topic: params.topic || '',
    count: params.count || 5,
  });

  const now = Date.now();
  const mapped: EnrichedQuestion[] = (data.questions || [])
    .filter((item) => item && typeof item.questionText === 'string' && item.questionText.trim())
    .map((item, idx) => {
      const isNum =
        Boolean(item.isNumerical) || !Array.isArray(item.options) || item.options.length < 4;
      const diffVal = item.difficulty === 0 || item.difficulty === 2 ? item.difficulty : 1;
      const cleanYear =
        typeof item.year === 'number' && item.year >= 2019 && item.year <= 2026 ? item.year : 2025;
      const cleanShift = String(item.shiftLabel || `JEE Main ${cleanYear}`)
        .replace(/examside/gi, 'JEE CRUSH')
        .trim();
      return {
        i: `web_${params.chId}_${now}_${idx}`,
        t: isNum ? 1 : 0,
        q: item.questionText.trim(),
        o: isNum ? [] : item.options.slice(0, 4).map((o) => String(o).trim()),
        k: isNum
          ? String(item.numericAnswer || '0').trim()
          : Math.min(3, Math.max(0, Number(item.correctOptionIndex) || 0)),
        s: sanitizeAiAnswer(String(item.solution || '').trim()),
        y: cleanYear,
        p: cleanShift,
        d: diffVal as DifficultyCode,
        m: [4, 1],
        snip: item.questionText.replace(/\$+/g, '').slice(0, 120),
        subKey: params.subKey,
        subName: params.subName,
        chId: params.chId,
        chName: params.chapterName,
      };
    });

  return {questions: mapped, model: data.model};
}

export async function requestExamPrepKaroMockPaper(params: {
  subjects: SubjectKey[];
  chapterName?: string;
  count?: number;
}): Promise<{questions: EnrichedQuestion[]; model: string}> {
  const data = await postJson<{questions: RawFetchedPYQ[]; model: string}>('/api/ai/mock-paper', {
    subjects: params.subjects,
    chapterName: params.chapterName || 'Full Syllabus PCM',
    count: params.count || 9,
  });

  const now = Date.now();
  const subNameMap: Record<SubjectKey, string> = {
    ph: 'Physics',
    ch: 'Chemistry',
    ma: 'Mathematics',
  };

  const mapped: EnrichedQuestion[] = (data.questions || [])
    .filter((item) => item && typeof item.questionText === 'string' && item.questionText.trim())
    .map((item, idx) => {
      const sk: SubjectKey =
        item.subKey === 'ph' || item.subKey === 'ch' || item.subKey === 'ma'
          ? item.subKey
          : params.subjects[idx % params.subjects.length] || 'ph';
      const isNum =
        Boolean(item.isNumerical) || !Array.isArray(item.options) || item.options.length < 4;
      const diffVal = item.difficulty === 0 || item.difficulty === 2 ? item.difficulty : 1;
      return {
        i: `epk_ai_${sk}_${now}_${idx}`,
        t: isNum ? 1 : 0,
        q: item.questionText.trim(),
        o: isNum ? [] : item.options.slice(0, 4).map((o) => String(o).trim()),
        k: isNum
          ? String(item.numericAnswer || '0').trim()
          : Math.min(3, Math.max(0, Number(item.correctOptionIndex) || 0)),
        s: sanitizeAiAnswer(String(item.solution || '').trim()),
        y: 2026,
        p: 'ExamPrepKaro NTA · Original Non-PYQ Mock',
        d: diffVal as DifficultyCode,
        m: [4, 1],
        snip: item.questionText.replace(/\$+/g, '').slice(0, 120),
        subKey: sk,
        subName: subNameMap[sk],
        chId: `epk_${sk}_${idx}`,
        chName: String(item.chapterName || params.chapterName || subNameMap[sk]).trim(),
      };
    });

  return {questions: mapped, model: data.model};
}

export function buildExternalQuestionPrompt(q: EnrichedQuestion, topicLabel?: string): string {
  return [
    `Solve this JEE Main ${q.y} (${q.subName} - ${q.chName}${topicLabel ? ` / ${topicLabel}` : ''}) question step-by-step with an exam shortcut:`,
    '',
    extractPlainQuestionText(q),
    '',
    `Official Answer Key: ${formatOfficialAnswer(q)}`,
  ].join('\n');
}
