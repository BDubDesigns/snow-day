import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Saves } from './saves.js';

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
