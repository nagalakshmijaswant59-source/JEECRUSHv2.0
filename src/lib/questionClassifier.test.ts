import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {describe, it} from 'node:test';
import type {PYQIndex, QuestionRecord} from '../types';
import {
  classifyModelArchetype,
  classifyQuestionTopic,
  extractPlainQuestionText,
  getChapterTopics,
  isImportantModelQuestion,
  isOrdinary2021To2026,
  selectTop1500Uids,
} from './questionClassifier';

const indexPath = path.resolve(process.cwd(), 'public/data/index.json');
const realIndex = JSON.parse(fs.readFileSync(indexPath, 'utf8')) as PYQIndex;

describe('JEECRUSH 2.0 Question Classifier', () => {
  it('selects ~1500 Top Must-Do questions balanced across all 78 chapters deterministically', () => {
    const first = selectTop1500Uids(realIndex, 1500);
    const second = selectTop1500Uids(realIndex, 1500);

    assert.equal(first.size, 1500);
    assert.deepEqual([...first], [...second]);

    for (const sub of realIndex.subjects) {
      for (const ch of sub.chs) {
        const countInChapter = ch.uids.filter((u) => first.has(u)).length;
        assert.ok(
          countInChapter >= 6,
          `Expected at least 6 Must-Do questions in ${ch.id} (${ch.name}), got ${countInChapter}`,
        );
      }
    }
  });

  it('filters 2021-2026 Ordinary PYQs accurately', () => {
    assert.equal(isOrdinary2021To2026(2026), true);
    assert.equal(isOrdinary2021To2026(2021), true);
    assert.equal(isOrdinary2021To2026(2020), false);
    assert.equal(isOrdinary2021To2026(2019), false);

    let count2021To2026 = 0;
    for (const meta of Object.values(realIndex.qMeta)) {
      if (isOrdinary2021To2026(meta[2])) count2021To2026++;
    }
    assert.ok(count2021To2026 > 2500, `Expected >2500 PYQs in 2021-2026, got ${count2021To2026}`);
  });

  it('detects NTA model archetypes cleanly', () => {
    const diagramQ: Pick<QuestionRecord, 't' | 'q' | 'o' | 'd'> = {
      t: 0,
      q: '<p>Find equivalent resistance of the circuit shown <img src="data:image/webp;base64,abc" /></p>',
      o: ['2', '4', '6', '8'],
      d: 1,
    };
    const matchQ: Pick<QuestionRecord, 't' | 'q' | 'o' | 'd'> = {
      t: 0,
      q: '<p>Match List-I with List-II and choose the correct code.</p>',
      o: ['A-I', 'A-II'],
      d: 1,
    };
    const statementQ: Pick<QuestionRecord, 't' | 'q' | 'o' | 'd'> = {
      t: 0,
      q: '<p>Given below are two statements: Statement I: Electric field inside conductor is zero.</p>',
      o: ['Both true', 'Both false'],
      d: 0,
    };
    const numQ: Pick<QuestionRecord, 't' | 'q' | 'o' | 'd'> = {
      t: 1,
      q: '<p>Calculate the rms current in Ampere.</p>',
      o: [],
      d: 1,
    };
    const easyCoreQ: Pick<QuestionRecord, 't' | 'q' | 'o' | 'd'> = {
      t: 0,
      q: '<p>The SI unit of power is</p>',
      o: ['Watt', 'Joule'],
      d: 0,
    };

    assert.equal(classifyModelArchetype(diagramQ), 'diagram_graph');
    assert.equal(classifyModelArchetype(matchQ), 'match_list');
    assert.equal(classifyModelArchetype(statementQ), 'statement_assertion');
    assert.equal(classifyModelArchetype(numQ), 'numerical_calc');
    assert.equal(classifyModelArchetype(easyCoreQ), 'core_concept');

    assert.equal(isImportantModelQuestion(diagramQ), true);
    assert.equal(isImportantModelQuestion(matchQ), true);
    assert.equal(isImportantModelQuestion(statementQ), true);
    assert.equal(isImportantModelQuestion(numQ), true);
    assert.equal(isImportantModelQuestion(easyCoreQ), false);
    assert.equal(isImportantModelQuestion({...easyCoreQ, d: 2}), true);
  });

  it('classifies real chapter questions into authentic JEE Main sub-topics for all 78 chapters', () => {
    for (const sub of realIndex.subjects) {
      for (const ch of sub.chs) {
        const topics = getChapterTopics(ch.id, ch.name, sub.k);
        assert.ok(topics.length >= 2, `Chapter ${ch.id} should have >= 2 topics`);
      }
    }

    const topicA = classifyQuestionTopic({
      chId: 'ph_0',
      chName: 'Alternating Current',
      subKey: 'ph',
      q: 'In a series LCR circuit at resonance, find the impedance and quality factor.',
      o: ['R', '2R'],
      s: 'At resonance XL = XC',
    });
    assert.equal(topicA.id, 'lcr');

    const topicB = classifyQuestionTopic({
      chId: 'ch_8',
      chName: 'Coordination Compounds',
      subKey: 'ch',
      q: 'Find the CFSE and spin-only magnetic moment of [Fe(CN)6]3- octahedral complex.',
      o: ['1.73 BM', '5.92 BM'],
      s: 'Strong field ligand leads to low spin configuration',
    });
    assert.equal(topicB.id, 'cft');

    const topicC = classifyQuestionTopic({
      chId: 'ma_14',
      chName: 'Matrices',
      subKey: 'ma',
      q: 'If A is a 3x3 matrix with det(A) = 2, find det(adj(adj(A))).',
      o: ['16', '32'],
      s: 'Using adjoint determinant property',
    });
    assert.equal(topicC.id, 'adj');
  });

  it('extracts clean plain text from HTML + diagrams + options', () => {
    const out = extractPlainQuestionText({
      t: 0,
      q: '<p>Find $I$ in the circuit <img src="data:image/webp;base64,xyz" /> &amp; verify.</p>',
      o: ['<span>2 A</span>', '<span>4 A</span>'],
    });
    assert.ok(out.includes('Find $I$ in the circuit'));
    assert.ok(out.includes('[Diagram/Figure included in question]'));
    assert.ok(out.includes('(A) 2 A'));
    assert.ok(out.includes('(B) 4 A'));
    assert.equal(out.includes('<span'), false);
  });
});
