import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTracker } from '../public/tracker.js';

const face = (x, extra) => ({ x, y: 0.2, width: 0.2, height: 0.3, ...extra });
const names = (tracker) => tracker.advance(0).map(({ name }) => name);

test('le tracé glisse vers la nouvelle position au lieu de sauter', () => {
  const tracker = createTracker();
  tracker.update([face(0.2)]);
  tracker.update([face(0.3)]);
  const [{ x }] = tracker.advance(40);
  assert.ok(x > 0.2 && x < 0.3, `x : ${x}`);
  assert.ok(Math.abs(tracker.advance(1000)[0].x - 0.3) < 0.001);
});

test('chaque prénom suit son visage, quel que soit l’ordre reçu', () => {
  const tracker = createTracker();
  tracker.update([face(0.1, { name: 'Ana' }), face(0.6, { name: 'Bob' })]);
  tracker.update([face(0.62), face(0.12)]);
  const [left, right] = tracker.advance(1000).sort((a, b) => a.x - b.x);
  assert.equal(left.name, 'Ana');
  assert.equal(right.name, 'Bob');
});

test('un visage disparaît après trois analyses sans lui', () => {
  const tracker = createTracker();
  tracker.update([face(0.2)]);
  tracker.update([]);
  tracker.update([]);
  assert.equal(tracker.advance(0).length, 1);
  tracker.update([]);
  assert.equal(tracker.advance(0).length, 0);
});

test('un prénom résiste à deux images ratées, pas à trois', () => {
  const tracker = createTracker();
  tracker.update([face(0.2, { name: 'Ana' })]);
  tracker.update([face(0.2, { name: null })]);
  tracker.update([face(0.2, { name: null })]);
  assert.deepEqual(names(tracker), ['Ana']);
  tracker.update([face(0.2, { name: null })]);
  assert.deepEqual(names(tracker), [null]);
});
