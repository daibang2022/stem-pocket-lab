import type { SampleSpec } from '../core/lensTypes';
import { deg, newSample, paintLabBackground, paintNoise, seeded } from './sampleUtils';

const SIZE = 512;
/** A 270° dial: 0 at 135°, 100 at 405° (i.e. 45°). */
const START_DEG = 135;
const SWEEP_DEG = 270;
const TICKS = 50;
/** Needle at 30% of the scale → 30 °C on a 0–100 °C dial. */
const FRACTION = 0.3;

/**
 * Second gauge preset: a 270° temperature dial (0–100 °C) with the needle at 30%.
 * Same dial-to-frame ratio as the canonical gauge so the keypoint model stays confident.
 */
export const temperatureGaugeSample: SampleSpec = {
  label: 'Ảnh mẫu 2: nhiệt kế 0–100 °C, kim ở 30%',
  params: { minVal: 0, maxVal: 100, unit: '°C', mode: 'auto' },
  make(): HTMLCanvasElement {
    const { canvas, ctx } = newSample(SIZE, SIZE);
    const rng = seeded(15);
    paintLabBackground(ctx, SIZE, SIZE, rng);
    const radius = Math.round(SIZE * 0.28);
    const cx = SIZE / 2;
    const cy = Math.round(SIZE * 0.52);

    ctx.beginPath();
    ctx.arc(cx, cy, radius + 14, 0, 2 * Math.PI);
    ctx.fillStyle = 'rgb(70,72,78)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
    ctx.fillStyle = 'rgb(250,250,248)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgb(150,152,158)';
    ctx.stroke();

    ctx.fillStyle = 'rgb(20,20,20)';
    ctx.strokeStyle = 'rgb(30,30,30)';
    for (let i = 0; i <= TICKS; i++) {
      const a = deg(START_DEG + (SWEEP_DEG * i) / TICKS);
      const long = i % 10 === 0;
      const inner = radius - (long ? 26 : 13);
      ctx.lineWidth = long ? 4 : 2;
      ctx.beginPath();
      ctx.moveTo(cx + inner * Math.cos(a), cy + inner * Math.sin(a));
      ctx.lineTo(cx + (radius - 8) * Math.cos(a), cy + (radius - 8) * Math.sin(a));
      ctx.stroke();
      if (long) {
        const rt = radius - 46;
        ctx.font = 'bold 18px Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String((i / TICKS) * 100), cx + rt * Math.cos(a), cy + rt * Math.sin(a));
      }
    }

    // unit label under the hub
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgb(40,40,44)';
    ctx.fillText('°C', cx, cy + radius * 0.45);

    const needle = deg(START_DEG + SWEEP_DEG * FRACTION);
    ctx.beginPath();
    ctx.moveTo(cx - 7 * Math.sin(needle), cy + 7 * Math.cos(needle));
    ctx.lineTo(cx + 7 * Math.sin(needle), cy - 7 * Math.cos(needle));
    ctx.lineTo(cx + (radius - 30) * Math.cos(needle), cy + (radius - 30) * Math.sin(needle));
    ctx.closePath();
    ctx.fillStyle = 'rgb(200,20,20)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, 11, 0, 2 * Math.PI);
    ctx.fillStyle = 'rgb(50,50,54)';
    ctx.fill();

    paintNoise(ctx, SIZE, SIZE, 2, rng);
    return canvas;
  },
};
