import type { SampleSpec } from '../core/lensTypes';
import { newSample, paintNoise, seeded } from './sampleUtils';

const WIDTH = 640;
const HEIGHT = 160;
const PX_PER_MM = 4;
const X0 = 40;

/**
 * Synthetic caliper: main millimetre scale + a 50-division vernier slid to 23,46 mm.
 * This is a line drawing: the model only reads ruler renders that match its training
 * data, so on this sample it honestly answers "not seen" — which exercises the
 * negative path. Use a real photo of the scale to get a reading.
 */
export const vernierSample: SampleSpec = {
  label: 'Ảnh mẫu: thước kẹp (ảnh vẽ — cần ảnh thật để đọc số)',
  // The drawing is not a photo: the model is expected to answer "not seen", so the
  // self-test checks that negative path instead of demanding a reliable reading.
  expectUnreliable: true,
  make(): HTMLCanvasElement {
    const { canvas, ctx } = newSample(WIDTH, HEIGHT);
    const rng = seeded(3);
    const jawX = X0 + 23.46 * PX_PER_MM;

    ctx.fillStyle = 'rgb(225,225,222)';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = 'rgb(190,192,196)';
    ctx.fillRect(20, 50, WIDTH - 40, 60);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgb(80,80,80)';
    ctx.strokeRect(20, 50, WIDTH - 40, 60);
    ctx.fillStyle = 'rgb(236,238,240)';
    ctx.fillRect(20, 53, WIDTH - 40, 2);

    // main scale
    ctx.strokeStyle = 'rgb(20,20,20)';
    ctx.fillStyle = 'rgb(20,20,20)';
    ctx.font = '12px Arial, sans-serif';
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'center';
    ctx.lineWidth = 1;
    for (let i = 0; i < Math.floor((WIDTH - 80) / PX_PER_MM); i++) {
      const x = X0 + i * PX_PER_MM;
      const length = i % 10 === 0 ? 26 : i % 5 === 0 ? 18 : 11;
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 50);
      ctx.lineTo(x + 0.5, 50 + length);
      ctx.stroke();
      if (i % 10 === 0) ctx.fillText(String(i / 10), x, 46);
    }

    // fixed jaw + sliding vernier block
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgb(40,40,40)';
    ctx.strokeRect(jawX - 30, 48, 76, 52);
    ctx.lineWidth = 1;
    for (let k = 0; k < 50; k++) {
      const x = jawX - 28 + k * (74 / 50);
      ctx.beginPath();
      ctx.moveTo(x, 100 - (k % 5 === 0 ? 16 : 10));
      ctx.lineTo(x, 100);
      ctx.stroke();
    }

    paintNoise(ctx, WIDTH, HEIGHT, 2, rng);
    return canvas;
  },
};
