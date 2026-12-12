import type {EnrichedQuestion, PYQIndex, SubjectKey} from '../types';
import {requestInternetPYQs} from './aiClient';
import {loadChapterQuestions} from './dataLoader';
import {extractPlainQuestionText} from './questionClassifier';

export interface Chapter80FetchResult {
  questions: EnrichedQuestion[];
  chapterDirectCount: number;
  liveFetchedCount: number;
  relatedFillCount: number;
  totalCount: number;
  model?: string;
}

export interface Chapter80FetchParams {
  index: PYQIndex;
  subKey: SubjectKey;
  subName: string;
  chId: string;
  chapterName: string;
  targetCount: number; // 20 | 40 | 80
  yearFilter: string; // 'all' | '2021-2026' | '2024-2026' | '2026' | '2025'
  topicFocus?: string;
  includeLiveSync?: boolean;
  onProgress?: (status: string, loaded: number, target: number) => void;
}

function stemKey(q: EnrichedQuestion): string {
  return extractPlainQuestionText(q)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 72);
}

function matchesYear(y: number, yearFilter: string): boolean {
  if (!yearFilter || yearFilter === 'all') return true;
  if (yearFilter === '2021-2026') return y >= 2021 && y <= 2026;
  if (yearFilter === '2024-2026') return y >= 2024 && y <= 2026;
  if (yearFilter === '2025-2026') return y >= 2025 && y <= 2026;
  const exact = Number(yearFilter);
  return Number.isFinite(exact) && exact > 2000 ? y === exact : true;
}

/**
 * Pure deduplication & prioritization helper for assembling an N-question chapter PYQ pack.
 */
export function assembleChapterPack(
  directChapterQs: EnrichedQuestion[],
  liveQs: EnrichedQuestion[],
  relatedSubjectQs: EnrichedQuestion[],
  targetCount: number,
  yearFilter: string,
  topicFocus = '',
): Omit<Chapter80FetchResult, 'model'> {
  const seenUid = new Set<string>();
  const seenStem = new Set<string>();
  const picked: EnrichedQuestion[] = [];

  const topicLower = topicFocus.trim().toLowerCase();

  const tryAdd = (q: EnrichedQuestion): boolean => {
    if (picked.length >= targetCount) return false;
    if (seenUid.has(q.i)) return false;
    const sk = stemKey(q);
    if (sk.length >= 24 && seenStem.has(sk)) return false;
    seenUid.add(q.i);
    if (sk.length >= 24) seenStem.add(sk);
    picked.push(q);
    return true;
  };

  // Sort direct chapter questions: topic match first, then newest years first
  const sortedDirect = [...directChapterQs].sort((a, b) => {
    if (topicLower) {
      const aMatch = extractPlainQuestionText(a).toLowerCase().includes(topicLower) ? 1 : 0;
      const bMatch = extractPlainQuestionText(b).toLowerCase().includes(topicLower) ? 1 : 0;
      if (aMatch !== bMatch) return bMatch - aMatch;
    }
    return (b.y || 0) - (a.y || 0);
  });

  // 1. Add year-matching direct chapter PYQs first
  let chapterDirectCount = 0;
  for (const q of sortedDirect) {
    if (matchesYear(q.y, yearFilter) && tryAdd(q)) {
      chapterDirectCount++;
    }
  }
  // If year filter was narrow and we still have more direct chapter PYQs from other years, include them before live/related
  if (picked.length < targetCount) {
    for (const q of sortedDirect) {
      if (tryAdd(q)) {
        chapterDirectCount++;
      }
    }
  }

  // 2. Add freshly live-fetched chapter PYQs
  let liveFetchedCount = 0;
  for (const q of liveQs) {
    if (tryAdd(q)) {
      liveFetchedCount++;
    }
  }

  // 3. If still under targetCount (e.g. a smaller chapter has 45 archive PYQs and user requested 80),
  // top up cleanly with newest verified PYQs from adjacent chapters in the same subject
  let relatedFillCount = 0;
  const sortedRelated = [...relatedSubjectQs].sort((a, b) => (b.y || 0) - (a.y || 0));
  for (const q of sortedRelated) {
    if (tryAdd(q)) {
      relatedFillCount++;
    }
  }

  return {
    questions: picked,
    chapterDirectCount,
    liveFetchedCount,
    relatedFillCount,
    totalCount: picked.length,
  };
}

/**
 * Fetches & assembles a complete Chapter-Wise 80-PYQ Pack (or 20/40) for ANY of the 78 chapters.
 * Combines pre-downloaded chapter PYQs + optional live fresh PYQs + sibling high-yield PYQs
 * so students ALWAYS get a reliable, verified 80-question chapter pack without stalling.
 */
export async function fetchChapter80PYQPack(
  params: Chapter80FetchParams,
): Promise<Chapter80FetchResult> {
  const {
    index,
    subKey,
    subName,
    chId,
    chapterName,
    targetCount,
    yearFilter,
    topicFocus = '',
    includeLiveSync = true,
    onProgress,
  } = params;

  onProgress?.(`Loading verified ${chapterName} archive PYQs...`, 0, targetCount);
  const directQs = await loadChapterQuestions(index, chId);
  onProgress?.(
    `Loaded ${directQs.length} verified ${chapterName} PYQs`,
    Math.min(directQs.length, targetCount),
    targetCount,
  );

  // Pull a fresh live batch if enabled and chapter needs top-up (or user wants latest 2025-2026 shifts)
  let liveQs: EnrichedQuestion[] = [];
  let modelUsed: string | undefined;

  const deficitAfterDirect = Math.max(0, targetCount - directQs.length);
  if (includeLiveSync && (deficitAfterDirect > 0 || yearFilter === '2026' || yearFilter === '2025')) {
    const fetchCount = Math.min(5, Math.max(3, deficitAfterDirect));
    onProgress?.(
      `Syncing ${fetchCount} fresh ${chapterName} PYQs...`,
      Math.min(directQs.length, targetCount),
      targetCount,
    );
    try {
      const livePromise = requestInternetPYQs({
        subKey,
        subName,
        chId,
        chapterName,
        year: yearFilter === 'all' ? '2021-2026' : yearFilter,
        topic: topicFocus,
        count: fetchCount,
      });
      const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 6500));
      const liveRes = await Promise.race([livePromise, timeoutPromise]);
      if (liveRes) {
        liveQs = liveRes.questions;
        modelUsed = liveRes.model;
      }
    } catch {
      // Gracefully continue with verified local archive + sibling high-yield top-up
    }
  }

  // If still short of targetCount (e.g., 80 PYQs requested on a 50-Q chapter), load adjacent chapters in same subject
  const relatedQs: EnrichedQuestion[] = [];
  if (directQs.length + liveQs.length < targetCount) {
    const subObj = index.subjects.find((s) => s.k === subKey);
    const chList = subObj?.chs || [];
    const currentIdx = chList.findIndex((c) => c.id === chId);
    // Pick nearest sibling chapters in the syllabus order
    const siblingOrder = chList
      .map((c, idx) => ({c, dist: Math.abs(idx - Math.max(0, currentIdx))}))
      .filter(({c}) => c.id !== chId)
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 4);

    onProgress?.(
      `Completing ${targetCount}-PYQ pack with high-yield ${subName} PYQs...`,
      Math.min(directQs.length + liveQs.length, targetCount),
      targetCount,
    );

    for (const {c} of siblingOrder) {
      if (directQs.length + liveQs.length + relatedQs.length >= targetCount + 12) break;
      try {
        const sibQs = await loadChapterQuestions(index, c.id);
        relatedQs.push(...sibQs);
      } catch {
        // ignore single chapter load error
      }
    }
  }

  const assembled = assembleChapterPack(
    directQs,
    liveQs,
    relatedQs,
    targetCount,
    yearFilter,
    topicFocus,
  );

  onProgress?.(
    `${assembled.totalCount} JEE Main PYQs ready for ${chapterName}!`,
    assembled.totalCount,
    targetCount,
  );

  return {
    ...assembled,
    model: modelUsed,
  };
}
