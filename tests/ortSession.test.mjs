import { mocks } from './_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

// Wire the test doubles before importing the module under test.
const ortLoader = await import('./mocks/ortLoader.mjs');
const binaryStore = await import('./mocks/binaryStore.mjs');
const prefs = await import('./mocks/prefs.mjs');
mocks.set('./ortLoader', new URL('./mocks/ortLoader.mjs', import.meta.url).href);
mocks.set('./binaryStore', new URL('./mocks/binaryStore.mjs', import.meta.url).href);
mocks.set('./prefs', new URL('./mocks/prefs.mjs', import.meta.url).href);

const ortSession = await import('../src/core/ortSession.ts');
const { AppError, disposeAll, getSession, getSessionCount, getRuntimeSnapshot, setBackend } = ortSession;

const SPEC = { id: 'test_model', file: 'test/model.onnx', bytes: 1024, input: [64, 64] };
const SPEC_B = { id: 'test_model_b', file: 'test/model_b.onnx', bytes: 2048, input: [64, 64] };

function resetAll() {
  ortLoader.reset();
  binaryStore.reset();
  prefs.reset();
  ortLoader.state.create = async () => ({ tag: 'session', released: false, release: async () => {} });
}

test('getSession loads once and caches the session', async () => {
  resetAll();
  await disposeAll();
  let created = 0;
  ortLoader.state.create = async () => {
    created += 1;
    return { tag: `s${created}`, release: async () => {} };
  };
  const first = await getSession(SPEC);
  const second = await getSession(SPEC);
  assert.equal(first, second);
  assert.equal(created, 1);
  assert.equal(getSessionCount(), 1);
  assert.equal(getRuntimeSnapshot().models.length, 1);
  assert.equal(getRuntimeSnapshot().totalBytes, SPEC.bytes);
});

test('concurrent getSession calls share one in-flight load', async () => {
  resetAll();
  await disposeAll();
  let created = 0;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  ortLoader.state.create = async () => {
    created += 1;
    await gate;
    return { tag: 's', release: async () => {} };
  };
  const a = getSession(SPEC);
  const b = getSession(SPEC);
  release();
  const [sa, sb] = await Promise.all([a, b]);
  assert.equal(sa, sb);
  assert.equal(created, 1);
});

test('disposeAll releases every session and clears the count', async () => {
  resetAll();
  await disposeAll();
  const released = [];
  ortLoader.state.create = async () => ({ tag: 's', release: async () => { released.push(1); } });
  await getSession(SPEC);
  await getSession(SPEC_B);
  assert.equal(getSessionCount(), 2);
  await disposeAll();
  assert.equal(getSessionCount(), 0);
  assert.equal(released.length, 2);
  assert.equal(getRuntimeSnapshot().models.length, 0);
});

test('a fetch failure surfaces as a Vietnamese AppError and leaves no session', async () => {
  resetAll();
  await disposeAll();
  binaryStore.state.fetchModel = async () => { throw new Error('Failed to fetch'); };
  await assert.rejects(() => getSession(SPEC), (error) => {
    assert.ok(error instanceof AppError);
    assert.match(error.message, /Không tải được model/);
    assert.match(error.message, /mất kết nối mạng/);
    return true;
  });
  assert.equal(getSessionCount(), 0);
  assert.equal(getRuntimeSnapshot().progress[SPEC.id], undefined);
});

test('a session-creation failure surfaces as an AppError', async () => {
  resetAll();
  await disposeAll();
  ortLoader.state.create = async () => { throw new Error('boom'); };
  await assert.rejects(() => getSession(SPEC), (error) => {
    assert.ok(error instanceof AppError);
    assert.match(error.message, /Không khởi tạo được model/);
    return true;
  });
  assert.equal(getSessionCount(), 0);
});

test('switching backend while a model is loading does not deadlock and drops the stale session', async () => {
  resetAll();
  await disposeAll();
  await setBackend('wasm');
  const created = [];
  let releaseFirst;
  const gate = new Promise((resolve) => { releaseFirst = resolve; });
  let started;
  const startedPromise = new Promise((resolve) => { started = resolve; });
  ortLoader.state.create = async (buffer, options) => {
    const tag = options.executionProviders[0];
    created.push(tag);
    if (created.length === 1) {
      started();
      await gate; // hold the first (wasm) session open
    }
    const session = { tag, release: async () => { session.released = true; } };
    return session;
  };
  const pending = getSession(SPEC);
  await startedPromise; // the first session is mid-flight
  const switching = setBackend('webgpu');
  releaseFirst();
  const session = await pending;
  await switching;
  assert.equal(session.tag, 'webgpu');
  assert.equal(created[0], 'wasm');
  assert.equal(created[1], 'webgpu');
  assert.equal(getSessionCount(), 1);
  assert.equal(getRuntimeSnapshot().backend, 'webgpu');
});

test('the stale session is released when the generation moves on', async () => {
  resetAll();
  await disposeAll();
  await setBackend('wasm');
  const sessions = [];
  let releaseFirst;
  const gate = new Promise((resolve) => { releaseFirst = resolve; });
  let started;
  const startedPromise = new Promise((resolve) => { started = resolve; });
  ortLoader.state.create = async (buffer, options) => {
    const session = { tag: options.executionProviders[0], released: false, release: async () => { session.released = true; } };
    sessions.push(session);
    if (sessions.length === 1) {
      started();
      await gate;
    }
    return session;
  };
  const pending = getSession(SPEC);
  await startedPromise;
  const switching = setBackend('webgpu');
  releaseFirst();
  await pending;
  await switching;
  assert.equal(sessions.length, 2);
  assert.equal(sessions[0].released, true);
  assert.equal(sessions[1].released, false);
});

test('WebGPU failure falls back to the WASM provider and records the fallback', async () => {
  resetAll();
  await disposeAll();
  await setBackend('webgpu');
  ortLoader.state.create = async (buffer, options) => {
    if (options.executionProviders[0] === 'webgpu') throw new Error('WebGPU unavailable');
    return { tag: 'wasm', release: async () => {} };
  };
  const session = await getSession(SPEC);
  assert.equal(session.tag, 'wasm');
  assert.equal(ortLoader.state.fellBack, true);
  assert.equal(getRuntimeSnapshot().backend, 'wasm');
  assert.equal(prefs.store.get('prefs.backend'), JSON.stringify('wasm'));
});

test('setBackend to the current backend is a no-op', async () => {
  resetAll();
  await disposeAll();
  await setBackend('wasm');
  let created = 0;
  ortLoader.state.create = async () => {
    created += 1;
    return { tag: 'wasm', release: async () => {} };
  };
  await getSession(SPEC);
  assert.equal(getSessionCount(), 1);
  await setBackend('wasm');
  assert.equal(getSessionCount(), 1);
  assert.equal(created, 1);
});

test('setOfflineStore updates the snapshot flag', async () => {
  resetAll();
  await ortSession.setOfflineStore(false);
  assert.equal(getRuntimeSnapshot().offlineStore, false);
  await ortSession.setOfflineStore(true);
  assert.equal(getRuntimeSnapshot().offlineStore, true);
});
