import './_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { MIB, median, measureWarmRun, modelFootprint, summarize, toMiB, uniqueModels } from '../src/selftest/benchmark.ts';
import { createBenchmarkReport, serializeReport, ORT_RUNTIME_VERSION } from '../src/selftest/benchmarkReport.ts';

/** The 7 declared ONNX files, byte-for-byte as the app declares them. */
const MODELS = [
  { id: 'resistor_kpts', bytes: 12_538_281 }, { id: 'band_reader', bytes: 6_343_594 },
  { id: 'vernierlens_v1', bytes: 4_657_298 }, { id: 'gauge_keypoints', bytes: 12_688_474 },
  { id: 'meniscus_net', bytes: 4_304_658 }, { id: 'doc_dewarp', bytes: 4_837_931 },
  { id: 'doc_clean', bytes: 2_486_502 },
];
const check = (over = {}) => ({
  id: 'lens/mode', name: 'Lens · Mode', passed: true, backend: 'wasm', wallMs: 100, ms: 50,
  warmMs: 10, modelBytes: 1024, models: [{ id: 'm', bytes: 1024 }], finite: true, confidence: 0.9, ...over,
});
const START = '2026-12-21T00:00:00.000Z';

test('toMiB converts bytes and MIB is 1 MiB', () => {
  assert.equal(MIB, 1_048_576);
  assert.equal(toMiB(MIB), 1);
  assert.equal(toMiB(0), 0);
  assert.ok(Math.abs(toMiB(12_538_281) - 11.9574) < 1e-3);
});
test('uniqueModels deduplicates by id, keeps first-seen order, returns copies', () => {
  const input = [{ id: 'b', bytes: 20 }, { id: 'a', bytes: 10 }, { id: 'b', bytes: 20 }];
  const unique = uniqueModels(input);
  assert.deepEqual(unique, [{ id: 'b', bytes: 20 }, { id: 'a', bytes: 10 }]);
  assert.notEqual(unique[0], input[0]);
  assert.throws(() => uniqueModels([{ id: 'a', bytes: 10 }, { id: 'a', bytes: 11 }]), /two sizes/);
  assert.throws(() => uniqueModels([{ id: 'a', bytes: -1 }]), /invalid byte size/);
  assert.throws(() => uniqueModels([{ id: 'a', bytes: NaN }]), /invalid byte size/);
});

test('modelFootprint sums the 7 STEM Pocket Lab models to one deduplicated total', () => {
  const footprint = modelFootprint(MODELS);
  assert.equal(footprint.models.length, 7);
  assert.equal(footprint.bytes, 47_856_738);
  assert.ok(Math.abs(footprint.mib - 45.64) < 0.01);
  const doubled = modelFootprint([...MODELS, ...MODELS]); // duplicates must not inflate the total
  assert.equal(doubled.bytes, footprint.bytes);
  assert.equal(doubled.models.length, 7);
  assert.deepEqual(modelFootprint([]), { models: [], bytes: 0, mib: 0 });
});

test('median handles empty, odd, even and non-finite input without mutating it', () => {
  assert.equal(median([]), null);
  assert.equal(median([5]), 5);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  const input = [4, NaN, 2, Infinity];
  assert.equal(median(input), 3);
  assert.deepEqual(input, [4, NaN, 2, Infinity]);
});

test('measureWarmRun returns the value and a non-negative elapsed time', async () => {
  const { value, warmMs } = await measureWarmRun(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    return 'done';
  });
  assert.equal(value, 'done');
  assert.ok(Number.isFinite(warmMs) && warmMs >= 0);
  await assert.rejects(() => measureWarmRun(async () => { throw new Error('boom'); }), /boom/);
});

test('summarize counts passed and failed checks and sets the status', () => {
  const passed = summarize([check(), check({ id: 'b' })]);
  assert.equal(passed.status, 'passed');
  assert.equal(passed.checks, 2);
  assert.equal(passed.passed, 2);
  assert.equal(passed.failed, 0);
  const failed = summarize([check(), check({ id: 'b', passed: false })]);
  assert.equal(failed.status, 'failed');
  assert.equal(failed.passed, 1);
  assert.equal(failed.failed, 1);
  assert.equal(summarize([]).status, 'empty');
});

test('summarize times only passed checks and returns null when none qualify', () => {
  const summary = summarize([check({ warmMs: 10 }), check({ id: 'b', warmMs: 30 }), check({ id: 'c', passed: false, warmMs: 500 })]);
  assert.equal(summary.measuredWarmChecks, 2);
  assert.equal(summary.totalWarmMs, 40);
  assert.equal(summary.medianWarmMs, 20);
  const none = summarize([check({ warmMs: null }), check({ id: 'b', passed: false, warmMs: 12 }), check({ id: 'c', warmMs: -1 }), check({ id: 'd', warmMs: NaN })]);
  assert.equal(none.measuredWarmChecks, 0);
  assert.equal(none.totalWarmMs, null);
  assert.equal(none.medianWarmMs, null);
});

test('summarize keeps unrounded floating-point sums and medians', () => {
  const summary = summarize([check({ warmMs: 0.1 }), check({ id: 'b', warmMs: 0.2 }), check({ id: 'c', warmMs: 0.3 })]);
  assert.equal(summary.totalWarmMs, 0.1 + 0.2 + 0.3);
  assert.equal(summary.medianWarmMs, 0.2);
  assert.notEqual(summary.totalWarmMs, 0.6); // 0.6000000000000001 — rounding would hide this
});

test('summarize deduplicates model bytes across checks', () => {
  const summary = summarize([
    check({ models: [{ id: 'a', bytes: 100 }], modelBytes: 100 }),
    check({ id: 'b', models: [{ id: 'a', bytes: 100 }, { id: 'b', bytes: 50 }], modelBytes: 150 }),
  ]);
  assert.equal(summary.uniqueModelBytes, 150);
  assert.ok(Math.abs(summary.uniqueModelMiB - toMiB(150)) < 1e-12);
});

test('createBenchmarkReport builds a JSON-safe schemaVersion 1 snapshot', () => {
  const report = createBenchmarkReport([check()], START);
  assert.equal(report.schemaVersion, 1);
  assert.equal(report.application, 'STEM Pocket Lab');
  assert.equal(report.startedAt, START);
  assert.equal(report.runtime, ORT_RUNTIME_VERSION);
  assert.equal(report.summary.checks, 1);
  assert.equal(report.summary.status, 'passed');
  assert.ok(Date.parse(report.finishedAt) >= Date.parse(START));
  assert.deepEqual(JSON.parse(serializeReport(report)), report);
});

test('createBenchmarkReport does not mutate the input checks', () => {
  const input = [check({ models: [{ id: 'a', bytes: 10 }] })];
  const snapshot = JSON.stringify(input);
  const report = createBenchmarkReport(input, START);
  assert.equal(JSON.stringify(input), snapshot);
  assert.notEqual(report.checks[0], input[0]);
  assert.notEqual(report.checks[0].models, input[0].models);
  assert.notEqual(report.checks[0].models[0], input[0].models[0]);
});

test('createBenchmarkReport strips non-JSON fields and keeps the optional error', () => {
  const dirty = check({ error: 'Không tải được model', canvas: { width: 10 }, result: { raw: null } });
  const serialized = JSON.parse(serializeReport(createBenchmarkReport([dirty], START)));
  assert.equal(serialized.checks[0].error, 'Không tải được model');
  assert.equal('canvas' in serialized.checks[0], false);
  assert.equal('result' in serialized.checks[0], false);
  assert.equal(JSON.stringify(serialized.checks[0]).includes('canvas'), false);
});

test('createBenchmarkReport drops an empty error and normalises bad numbers', () => {
  const report = createBenchmarkReport([check({ error: '', warmMs: NaN, confidence: Infinity })], START);
  assert.equal('error' in report.checks[0], false);
  assert.equal(report.checks[0].warmMs, null);
  assert.equal(report.checks[0].confidence, null);
  const empty = createBenchmarkReport([], START);
  assert.equal(empty.summary.status, 'empty');
  assert.equal(empty.summary.checks, 0);
  assert.equal(empty.summary.totalWarmMs, null);
  assert.equal(empty.environment.backend, 'unknown');
});