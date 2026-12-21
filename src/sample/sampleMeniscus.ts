import type { SampleSpec } from '../core/lensTypes';
import { newSample, paintLabBackground, paintNoise, seeded } from './sampleUtils';

/**
 * Square frame on purpose: the model scores the meniscus far higher when the tube keeps
 * plenty of surroundings (a tube filling the frame reads as "not seen").
 */
const SIZE = 768;
const TUBE_WIDTH = 67;
const TUBE_HEIGHT = 369;
/** Liquid fills the bottom 35% of the burette. */
const LEVEL = 0.35;
const LIQUID = 'rgb(200,60,60)';

/**
 * Synthetic burette with red liquid, scale 9.0 → 10.0 mL increasing downwards, the meniscus
 * at ≈ 9.6 mL. The model highlights the 10.0 mark as the lower reference and the 9.0 mark as
 * the upper one, so the sample carries those two values as its params.
 */
export const meniscusSample: SampleSpec = {
  label: 'Ảnh mẫu: buret 9–10 mL, mực nước ≈ 9,6 mL',
  params: { vLow: 10, vHigh: 9, unit: 'mL' },
  make(): HTMLCanvasElement {
    const { canvas, ctx } = newSample(SIZE, SIZE);
    const rng = seeded(9);
    paintLabBackground(ctx, SIZE, SIZE, rng);

    const tubeWidth = TUBE_WIDTH;
    const cx = SIZE / 2;
    const left = cx - tubeWidth / 2;
    const right = cx + tubeWidth / 2;
    const top = Math.round((SIZE - TUBE_HEIGHT) / 2);
    const bottom = top + TUBE_HEIGHT;
    const levelY = Math.round(bottom - (bottom - top) * LEVEL);

    // glass tube
    ctx.fillStyle = 'rgb(248,248,250)';
    ctx.fillRect(left, top, tubeWidth, bottom - top);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillRect(left + tubeWidth / 5, top, Math.max(2, tubeWidth / 14), bottom - top);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgb(120,124,130)';
    ctx.strokeRect(left, top, tubeWidth, bottom - top);

    // liquid + meniscus
    ctx.fillStyle = LIQUID;
    ctx.fillRect(left + 2, levelY + 6, tubeWidth - 4, bottom - levelY - 8);
    ctx.beginPath();
    ctx.ellipse(cx, levelY + 2, tubeWidth / 2 - 1, 10, 0, 0, 2 * Math.PI);
    ctx.fillStyle = 'rgb(218,78,78)';
    ctx.fill();

    // graduation marks with numbers
    const step = (bottom - top) / 14;
    const fontSize = Math.max(10, Math.round(tubeWidth / 4));
    ctx.font = `bold ${fontSize}px Arial, sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgb(30,30,34)';
    let y = bottom - step;
    let k = 0;
    let value = 10;
    while (y > top + step * 0.5) {
      const long = k % 5 === 0;
      ctx.fillRect(left, y - 1, tubeWidth * (long ? 0.55 : 0.3), 2);
      if (long) {
        ctx.textAlign = 'left';
        ctx.fillText(value.toFixed(1), right - tubeWidth * 0.42, y);
        value -= 0.5;
      }
      y -= step;
      k += 1;
    }

    // stopcock
    ctx.beginPath();
    ctx.moveTo(cx, bottom);
    ctx.lineTo(left, bottom + 30);
    ctx.lineTo(right, bottom + 30);
    ctx.closePath();
    ctx.fillStyle = 'rgb(200,200,205)';
    ctx.fill();
    ctx.strokeStyle = 'rgb(90,90,95)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgb(150,150,158)';
    ctx.fillRect(left - 10, bottom + 20, tubeWidth + 20, 24);
    ctx.strokeRect(left - 10, bottom + 20, tubeWidth + 20, 24);

    paintNoise(ctx, SIZE, SIZE, 2, rng);
    return canvas;
  },
};
