import type {EnrichedQuestion, PYQIndex, QuestionRecord, SubjectKey} from '../types';

let indexPromise: Promise<PYQIndex> | null = null;
let indexCache: PYQIndex | null = null;

const chapterCache = new Map<string, EnrichedQuestion[]>();
const chapterInFlight = new Map<string, Promise<EnrichedQuestion[]>>();

export async function loadPYQIndex(): Promise<PYQIndex> {
  if (indexCache) return indexCache;
  if (!indexPromise) {
    indexPromise = fetch('/data/index.json')
      .then((res) => {
        if (!res.ok) throw new Error(`Could not load PYQ index (${res.status})`);
        return res.json() as Promise<PYQIndex>;
      })
      .then((data) => {
        indexCache = data;
        return data;
      })
      .catch((err) => {
        indexPromise = null;
        throw err;
      });
  }
  return indexPromise;
}

export async function loadChapterQuestions(
  index: PYQIndex,
  chId: string,
): Promise<EnrichedQuestion[]> {
  const cached = chapterCache.get(chId);
  if (cached) return cached;

  const pending = chapterInFlight.get(chId);
  if (pending) return pending;

  let subKey: SubjectKey = 'ph';
  let subName = 'Physics';
  let chName = '';
  for (const s of index.subjects) {
    const found = s.chs.find((c) => c.id === chId);
    if (found) {
      subKey = s.k;
      subName = s.n;
      chName = found.name;
      break;
    }
  }

  const req = fetch(`/data/chapters/${chId}.json`)
    .then((res) => {
      if (!res.ok) throw new Error(`Failed to load chapter ${chName || chId}`);
      return res.json() as Promise<QuestionRecord[]>;
    })
    .then((rows) => {
      const enriched: EnrichedQuestion[] = rows.map((q) => ({
        ...q,
        subKey,
        subName,
        chId,
        chName,
      }));
      chapterCache.set(chId, enriched);
      chapterInFlight.delete(chId);
      return enriched;
    })
    .catch((err) => {
      chapterInFlight.delete(chId);
      throw err;
    });

  chapterInFlight.set(chId, req);
  return req;
}

export async function loadQuestionsByUids(
  index: PYQIndex,
  uids: string[],
): Promise<EnrichedQuestion[]> {
  if (uids.length === 0) return [];
  const neededChapters = new Set<string>();

  for (const uid of uids) {
    const meta = index.qMeta[uid];
    if (!meta) continue;
    const sub = index.subjects[meta[0]];
    const ch = sub?.chs[meta[1]];
    if (ch) neededChapters.add(ch.id);
  }

  const chapterLists = await Promise.all(
    Array.from(neededChapters).map((id) => loadChapterQuestions(index, id)),
  );
  const byUid = new Map<string, EnrichedQuestion>();
  for (const list of chapterLists) {
    for (const q of list) byUid.set(q.i, q);
  }

  const ordered: EnrichedQuestion[] = [];
  for (const uid of uids) {
    const found = byUid.get(uid);
    if (found) ordered.push(found);
  }
  return ordered;
}

const OFFLINE_CACHE_NAME = 'pyq-chapters-v1';

export async function getOfflineCachedCount(index: PYQIndex): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window)) return 0;
  try {
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    const keys = await cache.keys();
    const cachedSet = new Set(keys.map((req) => new URL(req.url).pathname));
    let count = 0;
    for (const s of index.subjects) {
      for (const ch of s.chs) {
        if (cachedSet.has(`/data/chapters/${ch.id}.json`)) count++;
      }
    }
    return count;
  } catch {
    return 0;
  }
}

export async function downloadAllChaptersForOffline(
  index: PYQIndex,
  onProgress: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<number> {
  const allIds = index.subjects.flatMap((s) => s.chs.map((c) => c.id));
  const total = allIds.length;
  let done = 0;

  const canCacheApi = typeof window !== 'undefined' && 'caches' in window;
  const cache = canCacheApi ? await caches.open(OFFLINE_CACHE_NAME) : null;

  const batchSize = 6;
  for (let i = 0; i < total; i += batchSize) {
    if (signal?.aborted) break;
    const batch = allIds.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (id) => {
        const url = `/data/chapters/${id}.json`;
        if (cache) {
          const existing = await cache.match(url);
          if (!existing) {
            const res = await fetch(url, {signal});
            if (res.ok) await cache.put(url, res.clone());
          }
        } else {
          await fetch(url, {signal});
        }
        done++;
        onProgress(done, total);
      }),
    );
  }
  return done;
}
