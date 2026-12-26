import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareItem, answerItem } from '../item.js';

const item = { dashboard: 'konjunktur/Arbeitsmarkt', question_stem: 'Wie viele?',
  options: ['2,4 Millionen', '1,3 Millionen', 'Keine Angabe'] };

test('only the route, question and ordered choices cross the browser boundary', () => {
  const request = prepareItem({ ...item, id: 'secret', correct_answer: 'secret', composition: 'secret',
    charts: ['secret'], tasks: ['secret'] });
  assert.deepEqual(request, { dashboard: item.dashboard,
    text: 'Wie viele?\n\n(A) 2,4 Millionen\n(B) 1,3 Millionen\n(C) Keine Angabe' });
});

test('reject invalid inputs before opening a page', async () => {
  for (const invalid of [{ options: ['A'] }, { options: ['A', ' '] }, { dashboard: '' }, { question_stem: ' ' }]) {
    assert.throws(() => prepareItem({ ...item, ...invalid }));
  }
  await assert.rejects(answerItem(item, { timeoutMs: 0 }));
  await assert.rejects(answerItem(item, { baseURL: 'https://example.com' }), /local dashboard/);
});

test('an open question has no choices, and an instruction follows the question and its choices', () => {
  const open = { dashboard: item.dashboard, question_stem: 'Wie viele?' };
  assert.equal(prepareItem(open).text, 'Wie viele?');
  assert.equal(prepareItem({ ...open, instruction: 'Antworte kurz.' }).text, 'Wie viele?\n\nAntworte kurz.');
  assert.equal(prepareItem({ ...item, instruction: 'Antwort: (X)' }).text,
    'Wie viele?\n\n(A) 2,4 Millionen\n(B) 1,3 Millionen\n(C) Keine Angabe\n\nAntwort: (X)');
});
