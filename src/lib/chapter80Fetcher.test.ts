import assert from 'node:assert/strict';
import test from 'node:test';
import type {EnrichedQuestion} from '../types';
import {assembleChapterPack} from './chapter80Fetcher';

function makeQ(id: string, year: number, stem: string, chName = 'Electrostatics'): EnrichedQuestion {
  return {
    i: id,
    t: 0,
    q: stem,
    o: ['A', 'B', 'C', 'D'],
    k: 0,
    s: 'Step-by-step solution',
    y: year,
    p: `JEE Main ${year}`,
    d: 1,
    m: [4, 1],
    subKey: 'ph',
    subName: 'Physics',
    chId: 'ph_0',
    chName,
  };
}

test('assembleChapterPack builds exact 80-PYQ pack with deduplication and priority order', () => {
  const direct = Array.from({length: 50}, (_, idx) =>
    makeQ(`d_${idx}`, 2021 + (idx % 6), `Direct unique electrostatics problem number ${idx} with charge Q`),
  );
  const live = [
    // Duplicate stem of direct[0] should be skipped
    makeQ('live_dup', 2025, 'Direct unique electrostatics problem number 0 with charge Q'),
    ...Array.from({length: 10}, (_, idx) =>
      makeQ(`l_${idx}`, 2026, `Fresh live fetched electrostatics shift problem ${idx} finding flux`),
    ),
  ];
  const related = Array.from({length: 40}, (_, idx) =>
    makeQ(`r_${idx}`, 2024, `Sibling capacitance high-yield problem number ${idx} finding energy`, 'Capacitance'),
  );

  const res = assembleChapterPack(direct, live, related, 80, '2021-2026');
  assert.equal(res.totalCount, 80);
  assert.equal(res.chapterDirectCount, 50);
  assert.equal(res.liveFetchedCount, 10);
  assert.equal(res.relatedFillCount, 20);
  assert.equal(new Set(res.questions.map((q) => q.i)).size, 80);
});
