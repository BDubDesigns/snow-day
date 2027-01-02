import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Saves } from './saves.js';
import { FOLDER } from './settings.js';

const folder = () => mkdtempSync(join(tmpdir(), 'saves-'));

test('what was kept is there the next time', () => {
  const at = folder();
  assert.deepEqual(new Saves(at).all(), {});
  assert.equal(new Saves(at).keep('snow-day-career', '{"day":3}'), true);
  assert.deepEqual(new Saves(at).all(), { 'snow-day-career': '{"day":3}' });
});

test('a save that was cut short comes back from the one before', () => {
  const at = folder();
  const saves = new Saves(at);
  saves.keep('career', '{"day":3}');
  saves.keep('career', '{"day":4}');
  writeFileSync(join(at, 'career.json'), '{"day":');
  assert.deepEqual(new Saves(at).all(), { career: '{"day":3}' });
  // Playing on doesn't put the broken one where the good one is.
  new Saves(at).keep('career', '{"day":5}');
  assert.equal(readFileSync(join(at, 'career.json.bak'), 'utf8'), '{"day":3}');
  assert.deepEqual(new Saves(at).all(), { career: '{"day":5}' });
});

test('one that is past reading is handed over as it is, so it can be put aside', () => {
  const at = folder();
  writeFileSync(join(at, 'career.json'), '{"day":');
  writeFileSync(join(at, 'career.json.bak'), '');
  assert.deepEqual(new Saves(at).all(), { career: '{"day":' });
  const aside = JSON.stringify({ why: 'garbled', text: '{"day":' });
  assert.equal(new Saves(at).keep('career-kept-1', aside), true);
  assert.deepEqual(new Saves(at).all(), { career: '{"day":', 'career-kept-1': aside });
});

test('one that cannot be written leaves the one before, and the game running', () => {
  const at = folder();
  const saves = new Saves(at);
  saves.keep('career', '{"day":3}');
  // As good as a full disk: there's no writing to this.
  mkdirSync(join(at, 'career.json.new'));
  assert.equal(saves.keep('career', '{"day":4}'), false);
  assert.deepEqual(new Saves(at).all(), { career: '{"day":3}' });
});

test('the saves are where they have always been', () => {
  // Every save there is, is in here. With another name for the game this still stays as it was.
  assert.equal(FOLDER, 'Its Sticking');
});

test('nothing but a save can be written, and nowhere else', () => {
  const at = folder();
  const saves = new Saves(at);
  for (const [name, text] of [
    ['../out', '{}'],
    ['a/b', '{}'],
    ['', '{}'],
    [7, '{}'],
    ['career', 'not json'],
    ['career', 7],
    ['career', `"${'x'.repeat(1024 * 1024)}"`],
  ])
    assert.equal(saves.keep(name, text), false);
  assert.deepEqual(readdirSync(at), []);
});

test('files that are not saves are left out', () => {
  const at = folder();
  writeFileSync(join(at, 'steam_autocloud.vdf'), 'x');
  writeFileSync(join(at, 'Career.json'), '{}');
  assert.deepEqual(new Saves(at).all(), {});
});
