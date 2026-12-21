import './_loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { assetUrl, modelUrl } from '../src/core/paths.ts';

test('assetUrl joins the Vite base URL with a public path', () => {
  globalThis.__SPL_BASE_URL__ = '/';
  assert.equal(assetUrl('models/x.onnx'), '/models/x.onnx');
  assert.equal(assetUrl('/models/x.onnx'), '/models/x.onnx');
  assert.equal(assetUrl('ort/'), '/ort/');
});

test('assetUrl works under a sub-path deploy', () => {
  globalThis.__SPL_BASE_URL__ = '/lab/';
  assert.equal(assetUrl('models/x.onnx'), '/lab/models/x.onnx');
  assert.equal(assetUrl('/icons/icon-192.png'), '/lab/icons/icon-192.png');
  globalThis.__SPL_BASE_URL__ = '/';
});

test('modelUrl prefixes models/ exactly once', () => {
  globalThis.__SPL_BASE_URL__ = '/';
  assert.equal(modelUrl('resistorlens_v2/resistor_kpts.onnx'), '/models/resistorlens_v2/resistor_kpts.onnx');
  assert.equal(modelUrl('docrectify_v2/doc_clean.onnx'), '/models/docrectify_v2/doc_clean.onnx');
});
