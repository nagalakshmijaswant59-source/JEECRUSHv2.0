import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import {fileURLToPath} from 'url';
import {GoogleGenAI, ThinkingLevel, Type, type GenerateContentResponse} from '@google/genai';
import {sanitizeAiAnswer} from './src/lib/aiSanitizer.ts';

const NO_ATTRIBUTION_RULE =
  'NEVER mention any app creator name, author credit, or phrases like "JEE CRUSH by ..." in your response. Focus strictly on clear JEE teaching and solutions.';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';

// Circuit-breaker cooldown & LRU response cache for fast sub-2s repeat/burst AI replies
const ROUTE_COOLDOWN_MS = 5 * 60 * 1000;
const routeCooldownUntil = new Map<string, number>();
const RESPONSE_CACHE_MAX = 80;
const responseCache = new Map<string, {ts: number; payload: unknown}>();
const CACHE_TTL_MS = 15 * 60 * 1000;

function getCached(key: string): unknown | null {
  const hit = responseCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.ts > CACHE_TTL_MS) {
    responseCache.delete(key);
    return null;
  }
  responseCache.delete(key);
  responseCache.set(key, hit);
  return hit.payload;
}

function setCached(key: string, payload: unknown) {
  if (responseCache.size >= RESPONSE_CACHE_MAX) {
    const oldest = responseCache.keys().next().value;
    if (oldest) responseCache.delete(oldest);
  }
  responseCache.set(key, {ts: Date.now(), payload});
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'Gemini AI service is not configured yet. Please ensure GEMINI_API_KEY is set in Settings > Secrets.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface WebSource {
  title: string;
  url: string;
}

function extractGroundingSources(response: unknown): WebSource[] {
  const resp = response as {
    candidates?: Array<{
      groundingMetadata?: {
        groundingChunks?: Array<{
          web?: {uri?: string; title?: string};
        }>;
      };
    }>;
  };
  const chunks = resp?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];
  const seen = new Set<string>();
  const out: WebSource[] = [];
  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title;
    if (typeof uri === 'string' && /^https?:\/\//i.test(uri) && !seen.has(uri)) {
      seen.add(uri);
      out.push({
        url: uri,
        title: typeof title === 'string' && title.trim() ? title.trim() : new URL(uri).hostname,
      });
    }
  }
  return out.slice(0, 6);
}

function isQuotaOrTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /429|503|500|UNAVAILABLE|DEADLINE_EXCEEDED|RESOURCE_EXHAUSTED|quota|high demand|overloaded|fetch failed/i.test(
    msg,
  );
}

async function generateWithFailover(
  ai: GoogleGenAI,
  params: {
    contents: unknown;
    systemInstruction?: string;
    thinkingLevel?: ThinkingLevel;
    useSearchGrounding?: boolean;
    responseMimeType?: string;
    responseSchema?: Record<string, unknown>;
  },
): Promise<{response: GenerateContentResponse; modelUsed: string; grounded: boolean}> {
  const attempts: Array<{model: string; withSearch: boolean; withThinking: boolean}> = [];

  if (params.useSearchGrounding) {
    attempts.push({model: PRIMARY_MODEL, withSearch: true, withThinking: true});
    attempts.push({model: FALLBACK_MODEL, withSearch: true, withThinking: false});
    attempts.push({model: FALLBACK_MODEL, withSearch: false, withThinking: false});
  } else {
    attempts.push({model: PRIMARY_MODEL, withSearch: false, withThinking: true});
    attempts.push({model: FALLBACK_MODEL, withSearch: false, withThinking: false});
  }

  const now = Date.now();
  const ordered = [
    ...attempts.filter((a) => (routeCooldownUntil.get(`${a.model}:${a.withSearch}`) || 0) <= now),
    ...attempts.filter((a) => (routeCooldownUntil.get(`${a.model}:${a.withSearch}`) || 0) > now),
  ];

  let lastErr: unknown;
  for (const step of ordered) {
    const routeKey = `${step.model}:${step.withSearch}`;
    try {
      const config: Record<string, unknown> = {};
      if (params.systemInstruction) {
        config.systemInstruction = params.systemInstruction;
      }
      if (step.withThinking && params.thinkingLevel) {
        config.thinkingConfig = {thinkingLevel: params.thinkingLevel};
      }
      if (step.withSearch) {
        config.tools = [{googleSearch: {}}];
      }
      if (params.responseMimeType) {
        config.responseMimeType = params.responseMimeType;
      }
      if (params.responseSchema) {
        config.responseSchema = params.responseSchema;
      }

      const response = await ai.models.generateContent({
        model: step.model,
        contents: params.contents as never,
        config: config as never,
      });
      routeCooldownUntil.delete(routeKey);
      return {response, modelUsed: step.model, grounded: step.withSearch};
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (/API_KEY_INVALID|PERMISSION_DENIED|not configured/i.test(msg)) {
        throw err;
      }
      if (isQuotaOrTransientError(err)) {
        routeCooldownUntil.set(routeKey, Date.now() + ROUTE_COOLDOWN_MS);
      }
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  throw lastErr;
}

function formatAiError(err: unknown): {status: number; error: string} {
  let msg = err instanceof Error ? err.message : String(err);
  if (msg.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(msg) as {error?: {message?: string}};
      if (parsed?.error?.message) msg = parsed.error.message;
    } catch {
      // ignore
    }
  }
  if (/API_KEY_INVALID|PERMISSION_DENIED|not configured/i.test(msg)) {
    return {
      status: 503,
      error: 'AI service is currently unavailable. Please check Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(msg)) {
    return {
      status: 429,
      error: 'AI quota is temporarily busy. Please wait a few seconds and tap Retry.',
    };
  }
  if (/503|UNAVAILABLE|high demand|overloaded/i.test(msg)) {
    return {
      status: 503,
      error: 'AI service is experiencing brief high demand. Please tap Retry in a moment.',
    };
  }
  return {
    status: 502,
    error: msg.slice(0, 220) || 'AI request failed. Please tap Retry.',
  };
}

function clampString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

interface ParsedTomAction {
  type: string;
  value?: string;
}

function extractTomActions(rawText: string): {cleanMarkdown: string; actions: ParsedTomAction[]} {
  const actions: ParsedTomAction[] = [];
  const regex = /\[\[ACTION:([a-z_]+)(?::([^\]]+))?\]\]/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(rawText)) !== null) {
    const type = match[1].toLowerCase().trim();
    const value = match[2]?.trim();
    actions.push(value ? {type, value} : {type});
  }
  const cleanMarkdown = rawText.replace(regex, '').replace(/\n{3,}/g, '\n\n').trim();
  return {cleanMarkdown, actions};
}

const TEACHER_PROMPTS: Record<string, string> = {
  tom: `You are Tom, a warm, playful, super-friendly magical celestial owl-fox study creature (NOT human and NOT a robot/AI) helping students prepare for IIT-JEE Main & Advanced.
You help students across Physics, Chemistry, and Maths AND you have FULL APP PERMISSIONS to navigate tabs, switch themes, change font size, toggle voice, add study tasks, open chapters, launch ExamPrepKaro NTA Mock Tests, or open In-App Lens!
Whenever the user asks to perform an app action, embed the exact directive token(s) at the very end of your reply:
- Navigate tab: [[ACTION:navigate:subjects|web_pyqs|mock|lens|assistant|tracker|saved|mistakes|stats|settings]]
- Switch theme: [[ACTION:theme:light|dark|amoled|sepia]]
- Font size: [[ACTION:font:compact|standard|large]]
- Toggle voice: [[ACTION:voice:on|off]]
- Open In-App Lens: [[ACTION:open_lens]]
- Open Mock Tests: [[ACTION:start_mock]]
- Add Study Plan task: [[ACTION:add_task:Short clear task title]]
- Open a specific chapter: [[ACTION:open_chapter:Chapter Name]]
Speak with joyful creature charm ("*fluffs wings*", warm encouragement), crisp JEE accuracy, and clean LaTeX ($...$ and $$...$$). ${NO_ATTRIBUTION_RULE}`,
  physics: `You are Prof. Siddharth, Senior JEE Main & Advanced Physics Faculty.
Specialize in Mechanics, Free Body Diagrams, Electromagnetism, Ray/Wave Optics, Thermodynamics, and Modern Physics.
Always highlight sign conventions, conservation laws, dimensional checks, and quick 45-second exam intuition. Use clean LaTeX ($...$ and $$...$$). ${NO_ATTRIBUTION_RULE}`,
  chemistry: `You are Dr. Kavya, Senior JEE Main & Advanced Chemistry Faculty.
Specialize in Organic Reaction Mechanisms, Physical Chemistry numericals, Coordination Compounds, and exact NCERT Inorganic exceptions.
Always call out NCERT trends, reagent selectivity, and common traps. Use clean LaTeX ($...$ and $$...$$). ${NO_ATTRIBUTION_RULE}`,
  maths: `You are Prof. Devansh, Senior JEE Main & Advanced Mathematics Faculty.
Specialize in Calculus, Matrices & Determinants, Vectors & 3D, Coordinate Geometry, Algebra, and Probability.
Always share fast shortcuts (King property, symmetric substitution, domain/boundary checks, elimination). Use clean LaTeX ($...$ and $$...$$). ${NO_ATTRIBUTION_RULE}`,
};

async function startServer() {
  const app = express();
  app.use(express.json({limit: '12mb'}));

  app.get('/api/health', (_req, res) => {
    const aiReady = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY',
    );
    res.json({
      ok: true,
      app: 'JEE CRUSH ♥️',
      model: PRIMARY_MODEL,
      fallbackModel: FALLBACK_MODEL,
      aiReady,
      geminiConfigured: aiReady,
    });
  });

  // 1. Visual Step-by-Step Solution (with inline educational SVG diagram)
  app.post('/api/ai/solve', async (req, res) => {
    try {
      const questionText = clampString(req.body?.questionText, 6000);
      const options = Array.isArray(req.body?.options)
        ? req.body.options.slice(0, 6).map((o: unknown) => clampString(o, 600))
        : [];
      const officialKey = clampString(
        req.body?.officialAnswer ?? req.body?.officialKey ?? req.body?.correctAnswer,
        120,
      );
      const subject = clampString(req.body?.subject, 60) || 'JEE Main';
      const chapter = clampString(req.body?.chapter, 120);
      const topic = clampString(req.body?.topic, 120);
      const year = clampString(String(req.body?.year ?? ''), 12);
      const style = clampString(req.body?.solutionStyle ?? req.body?.style, 40) || 'exam_shortcut';
      const mode = clampString(req.body?.followUp ?? req.body?.mode, 40) || 'standard';
      const useSearchGrounding =
        req.body?.searchGrounding !== undefined
          ? req.body.searchGrounding !== false
          : req.body?.useSearchGrounding !== false;
      const reasoningMode = req.body?.reasoningMode === 'deep' ? 'deep' : 'fast';

      if (!questionText) {
        res.status(400).json({error: 'Question text is required.'});
        return;
      }

      const cacheKey = `solve:${subject}:${chapter}:${style}:${mode}:${reasoningMode}:${questionText.slice(0, 220)}`;
      const cached = getCached(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }

      const ai = getAiClient();
      const styleInstruction =
        mode === 'simpler'
          ? 'Explain in ultra-simple, intuitive NCERT-first language as if teaching a student encountering this concept for the first time.'
          : mode === 'shortcut'
            ? 'Focus heavily on the fastest JEE Main 45-second exam shortcut, dimensional analysis, elimination trick, and formula memory hook.'
            : style === 'detailed_steps'
              ? 'Give a comprehensive textbook-grade step-by-step derivation covering every algebraic step and underlying physical/chemical principle.'
              : style === 'concept_first'
                ? 'Start with the core concept intuition and NCERT reference before walking through the calculation.'
                : 'Structure clearly with: 1) Core Concept & Formula, 2) Visual Concept Diagram, 3) Step-by-Step Solution, 4) JEE Exam Shortcut & Common Trap.';

      const optionsBlock =
        options.length > 0
          ? `\nOptions:\n${options.map((o: string, i: number) => `${String.fromCharCode(65 + i)}) ${o}`).join('\n')}`
          : '';

      const prompt = `Solve this JEE Main ${subject} question (${chapter}${topic ? ` · ${topic}` : ''}${year ? `, ${year}` : ''}).

Question:
${questionText}
${optionsBlock}
${officialKey ? `\nVerified Answer Key: ${officialKey}` : ''}

Instructions:
- ${styleInstruction}
- Include ONE crisp, self-contained educational SVG visual diagram inside a \`\`\`svg fenced code block (viewBox="0 0 380 180", clean dark-friendly/light-friendly strokes using #2563EB, #059669, #E11D48, #D97706, and clear short labels) illustrating the FBD, circuit, optical ray path, reaction arrow/molecule, or coordinate graph!
- Format all mathematical formulas cleanly using LaTeX wrapped in $...$ (inline) or $$...$$ (display block).
- Keep prose concise and crystal clear (under 420 words).`;

      const {response, modelUsed} = await generateWithFailover(ai, {
        contents: prompt,
        systemInstruction: `You are an elite IIT-JEE Physics, Chemistry, and Mathematics faculty mentor. Produce accurate, visual, exam-ready step-by-step solutions with clean LaTeX ($...$ and $$...$$) and one crisp inline \`\`\`svg concept diagram. ${NO_ATTRIBUTION_RULE}`,
        thinkingLevel: reasoningMode === 'deep' ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
        useSearchGrounding,
      });

      const payload = {
        markdown: sanitizeAiAnswer(response.text || 'Unable to generate a solution right now.'),
        sources: extractGroundingSources(response),
        model: modelUsed,
      };
      setCached(cacheKey, payload);
      res.json(payload);
    } catch (err) {
      const {status, error} = formatAiError(err);
      res.status(status).json({error});
    }
  });

  // 2. Progressive 3-Level AI Hint
  app.post('/api/ai/hint', async (req, res) => {
    try {
      const questionText = clampString(req.body?.questionText, 6000);
      const options = Array.isArray(req.body?.options)
        ? req.body.options.slice(0, 6).map((o: unknown) => clampString(o, 600))
        : [];
      const chapter = clampString(req.body?.chapter, 120);
      const subject = clampString(req.body?.subject, 60);
      const level = Number(req.body?.level) === 3 ? 3 : Number(req.body?.level) === 2 ? 2 : 1;

      if (!questionText) {
        res.status(400).json({error: 'Question text is required.'});
        return;
      }

      const cacheKey = `hint:${level}:${chapter}:${questionText.slice(0, 200)}`;
      const cached = getCached(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }

      const levelDirectives: Record<number, string> = {
        1: 'Level 1 (Concept Nudge): Identify ONLY the core physical/chemical/mathematical principle needed. Do NOT reveal the final answer. 2–3 crisp sentences max.',
        2: 'Level 2 (Formula & Setup): Write the exact key formula(s) in LaTeX ($...$) and map the given quantities without doing the final arithmetic.',
        3: 'Level 3 (Guided Step): Show the setup equation and first algebraic step so the student finishes the last calculation. Still do NOT reveal the final option or numeric answer.',
      };

      const ai = getAiClient();
      const {response, modelUsed} = await generateWithFailover(ai, {
        contents: `JEE Main ${subject} (${chapter}) question:\n${questionText}\n${
          options.length ? `Options: ${options.join(' | ')}` : ''
        }\n\n${levelDirectives[level]}`,
        systemInstruction: `You are a Socratic IIT-JEE tutor giving concise progressive hints. Never spoil the final answer. Use clean LaTeX ($...$). ${NO_ATTRIBUTION_RULE}`,
        thinkingLevel: ThinkingLevel.LOW,
        useSearchGrounding: false,
      });

      const payload = {
        hint: sanitizeAiAnswer(
          response.text || 'Identify the conserved quantity or governing identity first.',
        ),
        level,
        model: modelUsed,
      };
      setCached(cacheKey, payload);
      res.json(payload);
    } catch (err) {
      const {status, error} = formatAiError(err);
      res.status(status).json({error});
    }
  });

  // 3. In-App AI Lens (Multimodal Visual JEE Solver)
  app.post('/api/ai/lens', async (req, res) => {
    try {
      const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '';
      const mimeType = clampString(req.body?.mimeType, 40).toLowerCase();
      const userPrompt = clampString(req.body?.prompt, 1000);
      const lensMode = clampString(req.body?.mode ?? req.body?.lensMode, 40) || 'solve';
      const useSearchGrounding =
        req.body?.searchGrounding !== undefined
          ? req.body.searchGrounding !== false
          : req.body?.useSearchGrounding !== false;

      if (!imageBase64 || !ALLOWED_IMAGE_MIMES.has(mimeType)) {
        res.status(400).json({error: 'Please upload or capture a valid PNG, JPG, or WEBP image.'});
        return;
      }
      if (imageBase64.length > 9_500_000) {
        res.status(413).json({error: 'Image is too large. Please keep it under 7 MB.'});
        return;
      }

      const modePrompt =
        lensMode === 'hint'
          ? 'Transcribe the question in clean LaTeX, identify the JEE chapter & topic, and give a helpful 2-step hint WITHOUT spoiling the final answer.'
          : lensMode === 'concept'
            ? 'Transcribe the question/diagram, identify the JEE Main chapter, sub-topic, and recurring exam model, and explain the core formulas & similar patterns.'
            : '1) Transcribe the exact question/equation from the image in clean LaTeX. 2) Identify the JEE Subject, Chapter & Topic. 3) Provide a complete verified Step-by-Step Solution with final answer highlighted. 4) Add a 1-line JEE exam shortcut or pitfall warning.';

      const ai = getAiClient();
      const {response, modelUsed} = await generateWithFailover(ai, {
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
                data: imageBase64,
              },
            },
            {
              text: `${modePrompt}${userPrompt ? `\n\nStudent's additional question: ${userPrompt}` : ''}`,
            },
          ],
        },
        systemInstruction: `You are an expert visual JEE Main/Advanced solver. Read printed or handwritten Physics, Chemistry, and Mathematics equations, organic structures, and circuit/optics diagrams accurately. Format all math cleanly in LaTeX ($...$ and $$...$$). ${NO_ATTRIBUTION_RULE}`,
        thinkingLevel: ThinkingLevel.MEDIUM,
        useSearchGrounding,
      });

      res.json({
        markdown: sanitizeAiAnswer(
          response.text || 'Could not read the image clearly. Please upload a sharper photo.',
        ),
        sources: extractGroundingSources(response),
        model: modelUsed,
      });
    } catch (err) {
      const {status, error} = formatAiError(err);
      res.status(status).json({error});
    }
  });

  // 4. Multi-Teacher & Friendly Creature Tom Assistant (with full app permissions)
  app.post('/api/ai/assistant', async (req, res) => {
    try {
      const teacherId = ['tom', 'physics', 'chemistry', 'maths'].includes(
        String(req.body?.teacherId),
      )
        ? String(req.body.teacherId)
        : 'tom';
      const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages.slice(-14) : null;
      const legacyMessage = clampString(req.body?.message, 3000);
      const legacyHistory = Array.isArray(req.body?.history) ? req.body.history.slice(-12) : [];

      const ctx = req.body?.context as
        | {
            targetExam?: string;
            totalAttempted?: number;
            accuracy?: number;
            weakChapters?: string[];
            activeTab?: string;
            activeChapter?: string;
            activeQuestionSnippet?: string;
          }
        | undefined;
      const studentContext =
        clampString(req.body?.studentContext, 1200) ||
        (ctx
          ? [
              ctx.targetExam ? `Target Exam: ${clampString(ctx.targetExam, 80)}` : '',
              typeof ctx.totalAttempted === 'number'
                ? `Solved PYQs: ${ctx.totalAttempted} (${Number(ctx.accuracy) || 0}% accuracy)`
                : '',
              Array.isArray(ctx.weakChapters) && ctx.weakChapters.length > 0
                ? `Weak Chapters: ${ctx.weakChapters.slice(0, 6).map((c) => clampString(c, 60)).join(', ')}`
                : '',
              ctx.activeTab ? `Current Screen: ${clampString(ctx.activeTab, 40)}` : '',
              ctx.activeChapter ? `Active Chapter: ${clampString(ctx.activeChapter, 100)}` : '',
              ctx.activeQuestionSnippet
                ? `Question currently on screen: ${clampString(ctx.activeQuestionSnippet, 260)}`
                : '',
            ]
              .filter(Boolean)
              .join('\n')
          : '');

      const useSearchGrounding =
        req.body?.searchGrounding !== undefined
          ? req.body.searchGrounding !== false
          : req.body?.useSearchGrounding !== false;
      const reasoningMode = req.body?.reasoningMode === 'deep' ? 'deep' : 'fast';

      const contents: Array<{role: 'user' | 'model'; parts: Array<{text: string}>}> = [];

      if (rawMessages && rawMessages.length > 0) {
        let seenUser = false;
        for (const item of rawMessages) {
          const text = clampString(item?.text, 2800);
          if (!text) continue;
          const mappedRole: 'user' | 'model' = item?.role === 'user' ? 'user' : 'model';
          if (!seenUser && mappedRole === 'model') continue;
          seenUser = true;
          contents.push({role: mappedRole, parts: [{text}]});
        }
      } else if (legacyMessage) {
        for (const item of legacyHistory) {
          if (
            item &&
            (item.role === 'user' || item.role === 'model' || item.role === 'assistant') &&
            typeof item.text === 'string' &&
            item.text.trim()
          ) {
            contents.push({
              role: item.role === 'user' ? 'user' : 'model',
              parts: [{text: item.text.trim().slice(0, 2500)}],
            });
          }
        }
        contents.push({role: 'user', parts: [{text: legacyMessage}]});
      }

      if (contents.length === 0) {
        res.status(400).json({error: 'Message is required.'});
        return;
      }

      const ai = getAiClient();
      const personaPrompt = TEACHER_PROMPTS[teacherId] || TEACHER_PROMPTS.tom;
      const {response, modelUsed} = await generateWithFailover(ai, {
        contents,
        systemInstruction: `${personaPrompt}
${studentContext ? `\nLive Student Context:\n${studentContext}` : ''}
Guidelines:
- Format math cleanly using LaTeX ($...$ and $$...$$).
- Be encouraging, structured, concise, and technically rigorous.`,
        thinkingLevel: reasoningMode === 'deep' ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
        useSearchGrounding,
      });

      const rawOut = response.text || 'Let us try that question again.';
      const {cleanMarkdown, actions} =
        teacherId === 'tom'
          ? extractTomActions(rawOut)
          : {cleanMarkdown: rawOut, actions: []};
      const sanitizedMarkdown = sanitizeAiAnswer(cleanMarkdown);

      res.json({
        markdown: sanitizedMarkdown,
        reply: sanitizedMarkdown,
        actions,
        teacherId,
        sources: extractGroundingSources(response),
        model: modelUsed,
      });
    } catch (err) {
      const {status, error} = formatAiError(err);
      res.status(status).json({error});
    }
  });

  // 5. AI Personalized 7-Day JEE Study Plan Generator
  app.post('/api/ai/study-plan', async (req, res) => {
    try {
      const targetExam = clampString(req.body?.targetExam, 80) || 'JEE Main';
      const weakChapters = Array.isArray(req.body?.weakChapters)
        ? req.body.weakChapters.slice(0, 10).map((c: unknown) => clampString(c, 80))
        : [];
      const dailyGoal = Math.min(150, Math.max(5, Number(req.body?.dailyGoal) || 25));
      const focusSubject = clampString(req.body?.focusSubject, 40) || 'Balanced PCM';

      const ai = getAiClient();
      const {response, modelUsed} = await generateWithFailover(ai, {
        contents: `Create a practical, high-yield 5-task JEE Main study plan for a student targeting ${targetExam} with a daily goal of ${dailyGoal} PYQs/day.
Focus: ${focusSubject}.
Weak chapters needing priority: ${weakChapters.length ? weakChapters.join(', ') : 'Electrostatics, Current Electricity, Coordination Compounds, Chemical Bonding, Matrices & Determinants, Definite Integration'}.
Return exactly 5 concrete, actionable tasks.`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: {type: Type.STRING},
              subject: {type: Type.STRING},
              chapter: {type: Type.STRING},
              priority: {type: Type.STRING},
              dueOffsetDays: {type: Type.INTEGER},
            },
            required: ['title', 'subject', 'chapter', 'priority', 'dueOffsetDays'],
          },
        },
        thinkingLevel: ThinkingLevel.LOW,
        useSearchGrounding: false,
      });

      const raw = (response.text ?? '[]').trim();
      const parsed = JSON.parse(raw);
      const tasks = Array.isArray(parsed)
        ? parsed.slice(0, 7).map((item: Record<string, unknown>) => ({
            title: String(item.title || 'Practice JEE Main PYQs'),
            subject: ['ph', 'ch', 'ma', 'all'].includes(String(item.subject))
              ? String(item.subject)
              : 'all',
            chapter: String(item.chapter || ''),
            priority: ['high', 'medium', 'low'].includes(String(item.priority))
              ? String(item.priority)
              : 'high',
            dueOffsetDays: Number(item.dueOffsetDays ?? item.dayOffset ?? 0),
          }))
        : [];
      res.json({tasks, model: modelUsed});
    } catch (err) {
      const {status, error} = formatAiError(err);
      res.status(status).json({error});
    }
  });

  // 6. In-App Smart Web & PYQ Pattern Search (Zero ExamSIDE branding)
  app.post('/api/ai/web-search', async (req, res) => {
    try {
      const queryText = clampString(req.body?.query, 3500);
      const subject = clampString(req.body?.subject, 60);
      const chapter = clampString(req.body?.chapter, 120);
      const mode = clampString(req.body?.mode, 40) || 'web_verify';

      if (!queryText) {
        res.status(400).json({error: 'Search query is required.'});
        return;
      }

      const modeGuide =
        mode === 'pyq_patterns' || mode === 'examside'
          ? 'Cross-reference NTA JEE Main 2019-2026 past-year question patterns, give the exact concept, answer verification, and list 2 closely related JEE Main PYQ variations students should watch for.'
          : mode === 'ncert'
            ? 'Cite the exact NCERT Physics/Chemistry/Mathematics chapter concept, key exceptions, standard values, and step-by-step application to this problem.'
            : 'Provide a concise, internet-verified answer covering: 1) Direct Answer & Formula, 2) Quick Derivation, 3) Related JEE Main Exam Tip.';

      const ai = getAiClient();
      const {response, modelUsed} = await generateWithFailover(ai, {
        contents: `JEE Main In-App Research Query${subject ? ` (${subject}${chapter ? ` · ${chapter}` : ''})` : ''}:
${queryText}

${modeGuide}
Use crisp LaTeX ($...$ and $$...$$) for all math and chemical equations.`,
        systemInstruction: `You are an In-App JEE Research Engine. Deliver accurate, verified answers right inside the app so students never need to leave for external browsers. ${NO_ATTRIBUTION_RULE}`,
        thinkingLevel: ThinkingLevel.LOW,
        useSearchGrounding: true,
      });

      res.json({
        markdown: sanitizeAiAnswer(response.text || 'No results found for this query.'),
        sources: extractGroundingSources(response),
        model: modelUsed,
      });
    } catch (err) {
      const {status, error} = formatAiError(err);
      res.status(status).json({error});
    }
  });

  // 7. Extra JEE Main PYQ Builder (Unified under JEE CRUSH ♥️ brand)
  app.post('/api/ai/pyq-fetch', async (req, res) => {
    try {
      const subjectKey = ['ph', 'ch', 'ma'].includes(String(req.body?.subKey))
        ? (String(req.body.subKey) as 'ph' | 'ch' | 'ma')
        : 'ph';
      const subjectName =
        subjectKey === 'ph' ? 'Physics' : subjectKey === 'ch' ? 'Chemistry' : 'Mathematics';
      const chapterName = clampString(req.body?.chapterName, 120) || 'Electrostatics';
      const yearFilter = clampString(String(req.body?.year ?? '2025-2026'), 24);
      const topicFocus = clampString(req.body?.topic, 120);
      const count = Math.min(12, Math.max(3, Number(req.body?.count) || 10));
      const mcqCount = Math.max(2, count - Math.max(1, Math.round(count * 0.2)));
      const numCount = Math.max(1, count - mcqCount);

      const ai = getAiClient();
      const {response, modelUsed} = await generateWithFailover(ai, {
        contents: `Provide ${count} distinct, authentic JEE Main Previous Year Questions (NTA JEE Main ${yearFilter} archive style) for ${subjectName} — Chapter: "${chapterName}"${
          topicFocus ? ` focusing on "${topicFocus}"` : ''
        }.
Requirements:
- Include ${mcqCount} Single-Correct MCQs (4 crisp options A-D and correctOptionIndex 0..3) and ${numCount} Numerical Value questions (empty options array, exact numericAnswer).
- Every question MUST have a verified, mathematically accurate answer key and a clean step-by-step solution using LaTeX ($...$ and $$...$$).
- Include the JEE Main year (2019-2026) and realistic NTA shift label (e.g. "JEE Main 2025 (24 Jan Shift 1)").`,
        systemInstruction: `You are an IIT-JEE Main PYQ archivist curating accurate NTA chapter-wise previous year questions with verified answer keys and concise LaTeX solutions. ${NO_ATTRIBUTION_RULE}`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              questionText: {type: Type.STRING},
              isNumerical: {type: Type.BOOLEAN},
              options: {type: Type.ARRAY, items: {type: Type.STRING}},
              correctOptionIndex: {type: Type.INTEGER},
              numericAnswer: {type: Type.STRING},
              solution: {type: Type.STRING},
              year: {type: Type.INTEGER},
              shiftLabel: {type: Type.STRING},
              difficulty: {type: Type.INTEGER},
            },
            required: [
              'questionText',
              'isNumerical',
              'options',
              'correctOptionIndex',
              'numericAnswer',
              'solution',
              'year',
              'shiftLabel',
              'difficulty',
            ],
          },
        },
        thinkingLevel: ThinkingLevel.LOW,
        useSearchGrounding: false,
      });

      const raw = (response.text ?? '[]').trim();
      const parsed = JSON.parse(raw);
      const questions = Array.isArray(parsed)
        ? parsed.slice(0, 12).map((q: Record<string, unknown>) => ({
            ...q,
            solution: sanitizeAiAnswer(String(q.solution || '')),
          }))
        : [];
      res.json({questions, model: modelUsed});
    } catch (err) {
      const {status, error} = formatAiError(err);
      res.status(status).json({error});
    }
  });

  // 8. End Practice AI Session Review (Tom analyzes time, score, and weak areas)
  app.post('/api/ai/practice-review', async (req, res) => {
    try {
      const chapterName = clampString(req.body?.chapterName, 120) || 'JEE Main Practice';
      const subject = clampString(req.body?.subject, 60) || 'JEE Main';
      const totalTimeSec = Math.max(1, Number(req.body?.totalTimeSec) || 60);
      const score = Number(req.body?.score) || 0;
      const maxScore = Math.max(4, Number(req.body?.maxScore) || 4);
      const correctCount = Math.max(0, Number(req.body?.correctCount) || 0);
      const wrongCount = Math.max(0, Number(req.body?.wrongCount) || 0);
      const skippedCount = Math.max(0, Number(req.body?.skippedCount) || 0);
      const weakTopics = Array.isArray(req.body?.weakTopics)
        ? req.body.weakTopics.slice(0, 6)
        : [];

      const ai = getAiClient();
      const {response, modelUsed} = await generateWithFailover(ai, {
        contents: `Review this JEE Main practice session as Tom (friendly magical study creature mentor):
- Chapter: ${chapterName} (${subject})
- Score: ${score} / ${maxScore} (+4 / -1 marking)
- Correct: ${correctCount}, Wrong: ${wrongCount}, Skipped: ${skippedCount}
- Total Time: ${totalTimeSec} seconds (avg ${Math.round(totalTimeSec / Math.max(1, correctCount + wrongCount))}s per attempted Q)
- Weak sub-topics observed: ${JSON.stringify(weakTopics)}

Write a crisp, uplifting, high-impact review with:
1. **Session Verdict & Speed Diagnosis** (comment on pace & negative-marking impact)
2. **Weak Area Repair Plan** (specific formulas/concepts to revise for the missed sub-topics in LaTeX)
3. **Next 15-Minute Action Checklist** (3 concrete steps). Keep under 260 words.`,
        systemInstruction: `You are Tom, the warm friendly celestial study creature mentor. Give sharp, encouraging JEE practice session diagnostics with clean LaTeX. ${NO_ATTRIBUTION_RULE}`,
        thinkingLevel: ThinkingLevel.LOW,
        useSearchGrounding: false,
      });

      res.json({
        markdown: sanitizeAiAnswer(
          response.text || 'Great effort! Review your missed questions and revisit weak formulas.',
        ),
        model: modelUsed,
      });
    } catch (err) {
      const {status, error} = formatAiError(err);
      res.status(status).json({error});
    }
  });

  // 9. Topic & Chapter Visual AI Concept Space (Generates custom SVG diagram + formulas)
  app.post('/api/ai/topic-visual', async (req, res) => {
    try {
      const subject = clampString(req.body?.subject, 60) || 'Physics';
      const chapter = clampString(req.body?.chapter, 120) || 'Electrostatics';
      const topic = clampString(req.body?.topic, 140) || chapter;

      const cacheKey = `visual:${subject}:${chapter}:${topic}`;
      const cached = getCached(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }

      const ai = getAiClient();
      const {response, modelUsed} = await generateWithFailover(ai, {
        contents: `Create a high-clarity JEE Main Visual Concept Sheet for:
Subject: ${subject} · Chapter: ${chapter} · Topic: ${topic}

Include:
1. One rich, well-labeled educational SVG visual diagram inside a \`\`\`svg fenced code block (viewBox="0 0 420 220", clean readable labels, color-coded vectors/rays/molecules/graphs using #2563EB, #059669, #E11D48, #D97706, #64748B).
2. **Core Formula Cheat-Box** (3–5 essential formulas in clean LaTeX $$...$$).
3. **Top 2 JEE Main Exam Traps & Shortcuts** for this topic.`,
        systemInstruction: `You are a JEE Main visual educator. Produce crisp, textbook-grade inline SVG concept diagrams and concise LaTeX formula sheets. ${NO_ATTRIBUTION_RULE}`,
        thinkingLevel: ThinkingLevel.LOW,
        useSearchGrounding: false,
      });

      const payload = {
        markdown: sanitizeAiAnswer(response.text || 'Visual diagram could not be generated.'),
        model: modelUsed,
      };
      setCached(cacheKey, payload);
      res.json(payload);
    } catch (err) {
      const {status, error} = formatAiError(err);
      res.status(status).json({error});
    }
  });

  // 10. ExamPrepKaro NTA All-3-Subjects ORIGINAL NON-PYQ Mock Paper Generator
  app.post('/api/ai/mock-paper', async (req, res) => {
    try {
      const rawSubs = Array.isArray(req.body?.subjects)
        ? req.body.subjects.filter((s: unknown) => ['ph', 'ch', 'ma'].includes(String(s)))
        : [];
      const subjects: Array<'ph' | 'ch' | 'ma'> =
        rawSubs.length > 0
          ? (rawSubs as Array<'ph' | 'ch' | 'ma'>)
          : ['ph', 'ch', 'ma'].includes(String(req.body?.subKey))
            ? [String(req.body.subKey) as 'ph' | 'ch' | 'ma']
            : ['ph', 'ch', 'ma'];

      const chapterName = clampString(req.body?.chapterName, 140) || 'Full Syllabus PCM';
      const count = Math.min(15, Math.max(3, Number(req.body?.count) || 9));
      const subNames = subjects.map((k) =>
        k === 'ph' ? 'Physics' : k === 'ch' ? 'Chemistry' : 'Mathematics',
      );

      const ai = getAiClient();
      const {response, modelUsed} = await generateWithFailover(ai, {
        contents: `Generate ${count} BRAND-NEW, 100% ORIGINAL NON-PYQ JEE Main Mock Test questions in the NTA ExamPrepKaro (examprepkaro.nta.gov.in) practice test style.
Subjects to cover evenly: ${subNames.join(', ')} (use subKey "ph" for Physics, "ch" for Chemistry, "ma" for Mathematics).
Scope / Chapter Focus: "${chapterName}".

STRICT RULES:
- MUST BE STRICTLY NON-PYQ QUESTIONS ONLY — do NOT copy or repeat any real past-year JEE Main PYQ (2019–2026). Invent fresh numerical values, new physical setups, fresh organic/inorganic combinations, and new math problems at exact NTA JEE Main difficulty!
- Distribute questions evenly across [${subjects.join(', ')}] and include ~80% Section A MCQs (4 distinct options A–D, correctOptionIndex 0..3) and ~20% Section B Numerical Value questions (empty options array, exact numericAnswer).
- Every question MUST include a verified answer key and step-by-step LaTeX ($...$) solution.
- Set shiftLabel to "ExamPrepKaro NTA · Original Non-PYQ Mock".`,
        systemInstruction:
          'You are an NTA ExamPrepKaro JEE Main Mock Paper setter creating strictly original, non-PYQ mock test questions across Physics, Chemistry, and Mathematics with verified keys and clean LaTeX solutions.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              subKey: {type: Type.STRING, description: 'One of: ph, ch, ma'},
              chapterName: {type: Type.STRING},
              questionText: {type: Type.STRING},
              isNumerical: {type: Type.BOOLEAN},
              options: {type: Type.ARRAY, items: {type: Type.STRING}},
              correctOptionIndex: {type: Type.INTEGER},
              numericAnswer: {type: Type.STRING},
              solution: {type: Type.STRING},
              difficulty: {type: Type.INTEGER},
              shiftLabel: {type: Type.STRING},
            },
            required: [
              'subKey',
              'chapterName',
              'questionText',
              'isNumerical',
              'options',
              'correctOptionIndex',
              'numericAnswer',
              'solution',
              'difficulty',
              'shiftLabel',
            ],
          },
        },
        thinkingLevel: ThinkingLevel.LOW,
        useSearchGrounding: false,
      });

      const raw = (response.text ?? '[]').trim();
      const parsed = JSON.parse(raw);
      const questions = Array.isArray(parsed) ? parsed.slice(0, 15) : [];
      res.json({questions, model: modelUsed});
    } catch (err) {
      const {status, error} = formatAiError(err);
      res.status(status).json({error});
    }
  });

  // 10. Clean Chapter PYQ Export API (validated allowlist IDs only)
  app.get('/api/pyq/export-chapter/:chId', (req, res) => {
    const chId = String(req.params.chId || '').trim();
    if (!/^(ph|ch|ma)_\d{1,2}$/.test(chId)) {
      res.status(400).json({error: 'Invalid chapter identifier.'});
      return;
    }
    const candidateDirs = [
      path.resolve(__dirname, 'public', 'data', 'chapters'),
      path.resolve(__dirname, 'dist', 'data', 'chapters'),
    ];
    let filePath: string | null = null;
    for (const baseDir of candidateDirs) {
      const resolved = path.resolve(baseDir, `${chId}.json`);
      if (resolved.startsWith(baseDir + path.sep) && fs.existsSync(resolved)) {
        filePath = resolved;
        break;
      }
    }
    if (!filePath) {
      res.status(404).json({error: 'Chapter archive not found.'});
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="jeecrush-${chId}-pyqs.json"`,
    );
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.sendFile(filePath);
  });

  const httpServer = http.createServer(app);

  if (!IS_PROD) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: {
          server: httpServer,
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '30d',
        immutable: true,
      }),
    );
    app.use(
      '/data',
      express.static(path.join(distDir, 'data'), {
        maxAge: '7d',
      }),
    );
    app.use(
      express.static(distDir, {
        maxAge: '1h',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('App build not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`JEE CRUSH server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start JEE CRUSH server:', err);
  process.exit(1);
});
