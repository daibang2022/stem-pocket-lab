import './_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readJson, removeKey, writeJson } from '../src/core/prefs.ts';

/** Minimal localStorage stand-in; `fail` makes every call throw like a blocked store. */
function fakeStorage(options = {}) {
  const data = new Map();
  return {
    data,
    fail: options.fail ?? false,
    getItem(key) {
      if (this.fail) throw new Error('blocked');
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      if (this.fail) throw new Error('blocked');
      data.set(key, String(value));
    },
    removeItem(key) {
      if (this.fail) throw new Error('blocked');
      data.delete(key);
    },
  };
}

test('writeJson then readJson round-trips a value under the spl. prefix', () => {
  globalThis.localStorage = fakeStorage();
  assert.equal(writeJson('prefs.theme', 'dark'), true);
  assert.equal(globalThis.localStorage.data.get('spl.prefs.theme'), '"dark"');
  assert.equal(readJson('prefs.theme', 'system'), 'dark');
  assert.deepEqual(readJson('prefs.params', { a: 1 }), { a: 1 });
});

test('readJson returns the fallback for a missing key', () => {
  globalThis.localStorage = fakeStorage();
  assert.equal(readJson('nope', 'fallback'), 'fallback');
  assert.deepEqual(readJson('nope', { a: 1 }), { a: 1 });
});

test('readJson returns the fallback when the stored JSON is corrupt', () => {
  globalThis.localStorage = fakeStorage();
  globalThis.localStorage.data.set('spl.broken', '{not json');
  assert.equal(readJson('broken', 'safe'), 'safe');
});

test('readJson and writeJson survive a storage that throws', () => {
  globalThis.localStorage = fakeStorage({ fail: true });
  assert.equal(readJson('any', 'fallback'), 'fallback');
  assert.equal(writeJson('any', 1), false);
  assert.doesNotThrow(() => removeKey('any'));
});

test('removeKey deletes the prefixed entry', () => {
  globalThis.localStorage = fakeStorage();
  writeJson('history.v1', [1, 2, 3]);
  assert.ok(globalThis.localStorage.data.has('spl.history.v1'));
  removeKey('history.v1');
  assert.equal(globalThis.localStorage.data.has('spl.history.v1'), false);
  assert.deepEqual(readJson('history.v1', []), []);
});

test('writeJson stores false, 0 and null without treating them as missing', () => {
  globalThis.localStorage = fakeStorage();
  writeJson('flag', false);
  writeJson('count', 0);
  writeJson('empty', null);
  assert.equal(readJson('flag', true), false);
  assert.equal(readJson('count', 9), 0);
  assert.equal(readJson('empty', 'x'), null);
});
