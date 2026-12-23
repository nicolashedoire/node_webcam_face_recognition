import assert from 'node:assert/strict';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { test } from 'node:test';
import { openPeople } from '../src/people.js';
import { temporaryFile } from './helpers.js';

const A = [1, 0, 0];
const B = [0, 1, 0];

test('les personnes sont retrouvées après un redémarrage', async (t) => {
  const file = await temporaryFile(t);
  const people = await openPeople(file);
  await Promise.all([people.add('Ana', A), people.add('Bob', B)]);

  const reopened = await openPeople(file);
  assert.deepEqual(reopened.names(), ['Ana', 'Bob']);
  assert.equal(reopened.identify([0.1, 0.9, 0]), 'Bob');
  assert.equal(reopened.identify([0, 0, 1]), null);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
});

test('un prénom déjà connu est complété, sans doublon', async (t) => {
  const people = await openPeople(await temporaryFile(t));
  await people.add('Ana', A);
  await people.add('ana', B);
  assert.deepEqual(people.names(), ['Ana']);
  assert.equal(people.identify(A), 'Ana');
  assert.equal(people.identify(B), 'Ana');
});

test('tout effacer vide aussi le fichier', async (t) => {
  const file = await temporaryFile(t);
  const people = await openPeople(file);
  await people.add('Ana', A);
  await people.clear();
  assert.deepEqual(people.names(), []);
  assert.equal(await readFile(file, 'utf8'), '[]');
});

test('un fichier abîmé est signalé et jamais écrasé', async (t) => {
  const file = await temporaryFile(t);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, '{abîmé');
  await assert.rejects(openPeople(file), /illisible/);
  assert.equal(await readFile(file, 'utf8'), '{abîmé');
});
