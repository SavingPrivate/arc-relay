import assert from 'node:assert/strict';
import test from 'node:test';
import { entry, findFiles, movePins, preferences } from '../src/model';
import { ORB_DEFAULTS } from '../src/orb/contract';

const paths = ['Research/Atlas.pdf', 'Work/Paper.md', 'Read/Atlas.md', 'Paper/Atlas.md', 'Café.md'];
const index = paths.map((path, i) => entry(path, 9 - i));
const pins = [paths[3], paths[4], 'Missing.md'];
const history = ['Missing.md', paths[4], paths[1], paths[0], paths[1]];
const find = (filter: Parameters<typeof findFiles>[3], query = '', max = 16, linked: string[] = []) =>
  findFiles(index, pins, history, filter, query, max, linked).map(item => item.path);

test('Default ordering is pinned, then history, then newest; stale and duplicate paths vanish', () => {
  assert.deepEqual(find('All'), [paths[3], paths[4], paths[1], paths[0], paths[2]]);
  assert.deepEqual(find('All', '', 2), pins.slice(0, 2));
});

test('Search ranks exact titles over prefixes over folder matches', () => {
  assert.deepEqual(find('All', 'atlas'), [paths[2], paths[3], paths[0]]);
  assert.deepEqual(find('All', 'paper'), [paths[1], paths[3]]);
  assert.deepEqual(find('All', ' ATLAS  PaPer '), [paths[3]]);
  assert.deepEqual(find('All', 'pdf'), [paths[0]]);
});

test('Unicode normalization, extensions, root paths and punctuation', () => {
  assert.deepEqual(find('All', 'CAFE\u0301'), [paths[4]]);
  assert.equal(index[4].folder, '');
  assert.equal(index[0].title, 'Atlas.pdf');
  assert.equal(entry('a.b.c.MD', 1).title, 'a.b.c');
  assert.deepEqual(find('All', '.+*'), []);
});

test('Filtering respects each collection and its order', () => {
  assert.deepEqual(find('Pinned'), pins.slice(0, 2));
  assert.deepEqual(find('Recent'), [paths[4], paths[1], paths[0]]);
  assert.deepEqual(find('Recent', 'a'), [paths[4], paths[1], paths[0]]);
  assert.deepEqual(find('Edited', 'atlas'), [paths[0], paths[2], paths[3]]);
  assert.deepEqual(find('Linked', '', 16, [paths[2], paths[2], paths[1], 'x']), [paths[1], paths[2]]);
  assert.deepEqual(find('Linked', 'atlas', 16, [paths[1], paths[2]]), [paths[2]]);
  assert.deepEqual(find('Linked'), []);
  assert.deepEqual(findFiles([], pins, history, 'All', '', 8), []);
});

test('Moving or deleting a folder preserves sibling prefixes and deduplicates new paths', () => {
  const before = ['Art/A.md', 'Articles/B.md', 'Art/Deep/C.md', 'B/A.md'];
  assert.deepEqual(movePins(before, 'Art', 'B'), ['B/A.md', 'Articles/B.md', 'B/Deep/C.md']);
  assert.deepEqual(movePins(before, 'Art'), ['Articles/B.md', 'B/A.md']);
  assert.deepEqual(movePins(before, 'Art/A.md', 'Q.md'), ['Q.md', ...before.slice(1)]);
  assert.deepEqual(movePins(before, 'Art/A.md'), before.slice(1));
});

test('Invalid or obsolete saved data resolves safely to defaults', () => {
  assert.deepEqual(preferences(null), { pins: [], limit: 16, showContext: true, signal: false, orb: ORB_DEFAULTS });
  assert.deepEqual(preferences({ pins: [null, 1, 'a', '', 'a'], limit: -1, showContext: false }),
    { pins: ['a'], limit: 16, showContext: false, signal: false, orb: ORB_DEFAULTS });
});

test('Signal is opt-in, preserves 1.0 settings and survives reload', () => {
  const old = { pins, limit: 32, showContext: false };
  assert.deepEqual(preferences(old), { ...old, signal: false, orb: ORB_DEFAULTS });
  assert.equal(preferences({ signal: 'false' }).signal, false);
  const enabled = { ...old, signal: true, orb: ORB_DEFAULTS };
  assert.deepEqual(preferences(JSON.parse(JSON.stringify(enabled))), enabled);
});

test('Orb controls survive reload and hostile numeric settings stay bounded', () => {
  const orb = { glow: 0, labels: false, speed: 0.5, autoRotate: false, palette: 'folders' };
  assert.deepEqual(preferences({ orb }).orb, orb);
  assert.deepEqual(preferences({ orb: { glow: 8, speed: -20, palette: 'wrong' } }).orb,
    { ...ORB_DEFAULTS, glow: 1.5, speed: 0.25 });
  assert.deepEqual(preferences({ orb: { speed: NaN, glow: Infinity } }).orb, ORB_DEFAULTS);
});

test('Large vault: results stay bounded and a late title outranks earlier partial matches', () => {
  const files = Array.from({ length: 50000 }, (_, i) => entry('Target ' + i + '.md', 50000 - i));
  files.push(entry('Target.md', 0));
  const matched = findFiles(files, [], [], 'All', 'target', 16);
  assert.equal(matched.length, 16);
  assert.equal(matched[0].title, 'Target');
});
