import type { SampleSpec } from '../core/lensTypes';
import { deg, newSample, paintLabBackground, paintNoise, seeded } from './sampleUtils';

const SIZE = 512;
const START_DEG = 180;
const SWEEP_DEG = 180;
const TICKS = 50;
/** Needle at 75% of the scale → 7,5 bar when the scale is 0 – 10 bar. */
const FRACTION = 0.75;

/**
 * Synthetic pressure gauge: half-circle dial with 0 – 5 numbered ticks, red needle at 75%.
 * The dial takes ~57% of the frame on purpose: the model's confidence head expects a
 * gauge with some surroundings (a dial filling the frame scores far lower).
 */
export const gaugeSample: SampleSpec = {
  label: 'Ảnh mẫu: đồng hồ 0–10 bar, kim ở 75%',
  // Params the drawing assumes; applied when this preset is picked so switching back resets them.
  params: { minVal: 0, maxVal: 10, unit: 'bar', mode: 'auto' },
  make(): HTMLCanvasElement {
    const { canvas, ctx } = newSample(SIZE, SIZE);
    const rng = seeded(5);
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
        ctx.fillText(String(i / 10), cx + rt * Math.cos(a), cy + rt * Math.sin(a));
      }
    }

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
