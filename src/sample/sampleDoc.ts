import type { SampleSpec } from '../core/lensTypes';
import { newSample, paintNoise, seeded } from './sampleUtils';

const SIZE = 512;
/** A sheet of paper photographed at an angle, slightly curled. */
const QUAD: Array<[number, number]> = [
  [60, 90],
  [470, 60],
  [500, 430],
  [30, 470],
];

/** Synthetic skewed document (dark desk, white page, grey "text lines"). */
export const docSample: SampleSpec = {
  label: 'Ảnh mẫu: trang giấy chụp nghiêng',
  // Params the drawing assumes for the normal UI path; the self-test adds the clean-up model.
  params: { dewarp: true, clean: false },
  selftestParams: { dewarp: true, clean: true },
  make(): HTMLCanvasElement {
    const { canvas, ctx } = newSample(SIZE, SIZE);
    const rng = seeded(4);
    ctx.fillStyle = 'rgb(60,60,64)';
    ctx.fillRect(0, 0, SIZE, SIZE);

    const traceQuad = (inset: number): void => {
      const cx = QUAD.reduce((s, p) => s + p[0], 0) / 4;
      const cy = QUAD.reduce((s, p) => s + p[1], 0) / 4;
      ctx.beginPath();
      QUAD.forEach(([x, y], i) => {
        const px = x + (cx - x) * inset;
        const py = y + (cy - y) * inset;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
    };

    // soft shadow under the page
    ctx.save();
    ctx.translate(8, 12);
    if ('filter' in ctx) ctx.filter = 'blur(10px)';
    traceQuad(0);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fill();
    ctx.restore();

    traceQuad(0);
    ctx.fillStyle = 'rgb(250,250,248)';
    ctx.fill();

    // "text": lines of random word lengths, clipped to the page
    ctx.save();
    traceQuad(0.09);
    ctx.clip();
    ctx.fillStyle = 'rgb(38,38,42)';
    for (let y = 118; y < 440; y += 26) {
      let x = 50;
      while (x < 470) {
        const word = rng.int(18, 64);
        if (rng.next() > 0.12) ctx.fillRect(x, y, word, 5);
        x += word + 11;
      }
    }
    // uneven lighting (a soft shadow across the lower-right corner)
    const shade = ctx.createLinearGradient(60, 60, 500, 470);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(0.6, 'rgba(0,0,0,0.04)');
    shade.addColorStop(1, 'rgba(0,0,0,0.3)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.restore();

    paintNoise(ctx, SIZE, SIZE, 2, rng);
    return canvas;
  },
};
