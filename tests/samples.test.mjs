import './_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

/** Minimal canvas 2D context: records calls, keeps the pixel buffers the samples read back. */
function makeContext(canvas) {
  const calls = [];
  const record = (name) => (...args) => {
    calls.push(name);
    return undefined;
  };
  const ctx = {
    calls,
    canvas,
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt',
    font: '', textAlign: 'left', textBaseline: 'alphabetic', filter: 'none',
    save: record('save'), restore: record('restore'), translate: record('translate'),
    rotate: record('rotate'), scale: record('scale'), beginPath: record('beginPath'),
    closePath: record('closePath'), moveTo: record('moveTo'), lineTo: record('lineTo'),
    arc: record('arc'), arcTo: record('arcTo'), ellipse: record('ellipse'),
    quadraticCurveTo: record('quadraticCurveTo'), fill: record('fill'), stroke: record('stroke'),
    clip: record('clip'), fillRect: record('fillRect'), strokeRect: record('strokeRect'),
    fillText: record('fillText'), setLineDash: record('setLineDash'),
    measureText: () => ({ width: 10 }),
    createLinearGradient: () => ({ addColorStop: () => undefined }),
    drawImage: record('drawImage'),
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    getImageData: (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: record('putImageData'),
  };
  return ctx;
}

function makeCanvas(width, height) {
  const canvas = { width, height, tagName: 'CANVAS' };
  canvas.getContext = () => (canvas._ctx ??= makeContext(canvas));
  return canvas;
}

globalThis.document ??= {
  createElement: (tag) => (tag === 'canvas' ? makeCanvas(1, 1) : { tagName: String(tag).toUpperCase() }),
};

const { resistorSample } = await import('../src/sample/sampleResistor.ts');
const { resistor5600Sample } = await import('../src/sample/resistorExtra.ts');
const { gaugeSample } = await import('../src/sample/sampleGauge.ts');
const { temperatureGaugeSample } = await import('../src/sample/gaugeExtra.ts');
const { meniscusSample } = await import('../src/sample/sampleMeniscus.ts');
const { blueMeniscusSample } = await import('../src/sample/meniscusExtra.ts');
const { docSample } = await import('../src/sample/sampleDoc.ts');
const { shadowDocumentSample } = await import('../src/sample/documentExtra.ts');
const { LENSES } = await import('../src/lenses/registry.ts');

const SAMPLES = [
  ['resistorSample', resistorSample],
  ['resistor5600Sample', resistor5600Sample],
  ['gaugeSample', gaugeSample],
  ['temperatureGaugeSample', temperatureGaugeSample],
  ['meniscusSample', meniscusSample],
  ['blueMeniscusSample', blueMeniscusSample],
  ['docSample', docSample],
  ['shadowDocumentSample', shadowDocumentSample],
];

test('every sample has a unique, non-empty Vietnamese label', () => {
  const labels = SAMPLES.map(([, sample]) => sample.label);
  assert.equal(new Set(labels).size, labels.length);
  for (const label of labels) {
    assert.ok(label.length > 10, `label too short: ${label}`);
    assert.match(label, /Ảnh mẫu/);
  }
});

test('extra samples are labelled "Ảnh mẫu 2" so they are distinguishable from the canonical one', () => {
  for (const [name, sample] of SAMPLES.filter(([n]) => /Extra|5600|temperature|blue|shadow/i.test(n))) {
    assert.match(sample.label, /^Ảnh mẫu 2:/, `${name} should be the second preset`);
  }
});

test('gaugeSample and docSample carry the params their drawings assume', () => {
  assert.deepEqual(gaugeSample.params, { minVal: 0, maxVal: 10, unit: 'bar', mode: 'auto' });
  assert.deepEqual(docSample.params, { dewarp: true, clean: false });
  // The self-test keeps exercising the clean-up model on the canonical doc sample.
  assert.deepEqual(docSample.selftestParams, { dewarp: true, clean: true });
});

test('extra sample params match their drawings', () => {
  assert.deepEqual(temperatureGaugeSample.params, { minVal: 0, maxVal: 100, unit: '°C', mode: 'auto' });
  assert.deepEqual(blueMeniscusSample.params, { vLow: 0, vHigh: 25, unit: 'mL' });
  assert.deepEqual(shadowDocumentSample.params, { dewarp: true, clean: true });
  assert.deepEqual(meniscusSample.params, { vLow: 10, vHigh: 9, unit: 'mL' });
  assert.deepEqual(resistorSample.params, { orientation: 'auto', widthScale: 1, manual: null });
  assert.deepEqual(resistor5600Sample.params, { orientation: 'auto', widthScale: 1, manual: null });
});

test('every sample draws a canvas of the expected size without throwing', () => {
  const expected = {
    resistorSample: [640, 480],
    resistor5600Sample: [640, 480],
    gaugeSample: [512, 512],
    temperatureGaugeSample: [512, 512],
    meniscusSample: [768, 768],
    blueMeniscusSample: [768, 768],
    docSample: [512, 512],
    shadowDocumentSample: [512, 512],
  };
  for (const [name, sample] of SAMPLES) {
    const canvas = sample.make();
    assert.deepEqual([canvas.width, canvas.height], expected[name], name);
  }
});

test('each sample actually paints (context receives draw calls)', () => {
  for (const [name, sample] of SAMPLES) {
    const canvas = sample.make();
    const calls = canvas.getContext('2d').calls;
    assert.ok(calls.length > 5, `${name} drew almost nothing`);
    assert.ok(calls.includes('fillRect') || calls.includes('fill') || calls.includes('drawImage'), name);
  }
});

test('extraSamples are wired onto the four modes that ship presets', () => {
  const byId = Object.fromEntries(LENSES.map((lens) => [lens.id, lens]));
  const modeOf = (lensId, modeId) => byId[lensId].modes.find((mode) => mode.id === modeId);
  assert.deepEqual(modeOf('resistor', 'bands').extraSamples, [resistor5600Sample]);
  assert.deepEqual(modeOf('meter', 'gauge').extraSamples, [temperatureGaugeSample]);
  assert.deepEqual(modeOf('meter', 'meniscus').extraSamples, [blueMeniscusSample]);
  assert.deepEqual(modeOf('docrectify', 'rectify').extraSamples, [shadowDocumentSample]);
  // vernier has no second preset yet.
  assert.equal(modeOf('vernier', 'reading').extraSamples, undefined);
});

test('the canonical sample of each mode stays first and untouched by extraSamples', () => {
  for (const lens of LENSES) {
    for (const mode of lens.modes) {
      assert.ok(mode.sample, `${lens.id}/${mode.id} lost its canonical sample`);
      for (const extra of mode.extraSamples ?? []) {
        assert.notEqual(extra.label, mode.sample.label, `${lens.id}/${mode.id} duplicate sample label`);
      }
    }
  }
});
