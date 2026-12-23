import test from 'node:test';
import assert from 'node:assert/strict';
import { HintDeck, decks, tierFor } from '../server/hints.ts';
import { MAX_QUESTION } from '../shared/protocol.ts';

test('в каждом наборе от 80 разных вопросов нужной длины', () => {
  for (const [tier, list] of Object.entries(decks)) {
    assert.ok(list.length >= 80, `${tier}: ${list.length}`);
    assert.equal(new Set(list).size, list.length);
    assert.ok(list.every((q) => q.trim() === q && q.length > 5 && q.length <= MAX_QUESTION));
  }
});
test('границы возраста', () => {
  assert.deepEqual([12, 13, 17, 18].map(tierFor), ['kids', 'teens', 'teens', 'adults']);
});
test('без повторов, пока набор не кончится', () => {
  const deck = new HintDeck(Math.random);
  const got = decks.teens.map(() => deck.draw(15));
  assert.equal(new Set(got).size, decks.teens.length);
  assert.ok(decks.teens.includes(deck.draw(15)));
});
