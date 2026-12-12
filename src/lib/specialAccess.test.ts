import assert from 'node:assert/strict';
import test from 'node:test';
import {EXAMPREPKARO_NON_PYQ_BANK, selectExamPrepKaroQuestions} from './examPrepKaroBank';
import {isValidSpecialAccessCode, normalizeAccessCode} from './specialAccess';

test('specialAccess accepts exact iitwallah code regardless of whitespace or case', () => {
  assert.equal(isValidSpecialAccessCode('iitwallah'), true);
  assert.equal(isValidSpecialAccessCode('  IITWALLAH  '), true);
  assert.equal(isValidSpecialAccessCode('IitWallah'), true);
  assert.equal(normalizeAccessCode('  IITWallah '), 'iitwallah');
});

test('specialAccess rejects empty or wrong codes', () => {
  assert.equal(isValidSpecialAccessCode(''), false);
  assert.equal(isValidSpecialAccessCode('jeecrush'), false);
  assert.equal(isValidSpecialAccessCode('iitwallah123'), false);
  assert.equal(isValidSpecialAccessCode('admin'), false);
});

test('ExamPrepKaro bank covers all three subjects strictly as non-PYQ original questions', () => {
  const ph = EXAMPREPKARO_NON_PYQ_BANK.filter((q) => q.subKey === 'ph');
  const ch = EXAMPREPKARO_NON_PYQ_BANK.filter((q) => q.subKey === 'ch');
  const ma = EXAMPREPKARO_NON_PYQ_BANK.filter((q) => q.subKey === 'ma');
  assert.ok(ph.length >= 10, 'Physics non-PYQ questions present');
  assert.ok(ch.length >= 10, 'Chemistry non-PYQ questions present');
  assert.ok(ma.length >= 10, 'Maths non-PYQ questions present');
  for (const q of EXAMPREPKARO_NON_PYQ_BANK) {
    assert.ok(
      q.p.toLowerCase().includes('non-pyq') && !q.p.toLowerCase().includes('examside'),
      `Expected non-PYQ label on ${q.i}, got: ${q.p}`,
    );
  }

  const mixed = selectExamPrepKaroQuestions(['ph', 'ch', 'ma'], 15);
  assert.equal(mixed.length, 15);
  assert.ok(mixed.some((q) => q.subKey === 'ph'));
  assert.ok(mixed.some((q) => q.subKey === 'ch'));
  assert.ok(mixed.some((q) => q.subKey === 'ma'));
});
