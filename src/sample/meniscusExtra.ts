import type { SampleSpec } from '../core/lensTypes';
import { newSample, paintLabBackground, paintNoise, seeded } from './sampleUtils';

/**
 * Second meniscus preset: a 0–25 mL cylinder with blue liquid, the meniscus nadir
 * sitting on the 15 mL mark. Scale ticks are inset 24 px from the tube ends and the
 * quadratic curve uses symmetric control offsets (-8 / +8) so P(0.5) lands on 15 mL.
 */
const SIZE = 768;
const TUBE_WIDTH = 68;
const TUBE_HEIGHT = 370;
const SCALE_INSET = 24;
const MAX_ML = 25;
const LEVEL_ML = 15;
const LIQUID = 'rgb(40,110,200)';

export const blueMeniscusSample: SampleSpec = {
  label: 'Ảnh mẫu 2: ống đong 0–25 mL, mực ≈ 15 mL',
  params: { vLow: 0, vHigh: 25, unit: 'mL' },
  make(): HTMLCanvasElement {
    const { canvas, ctx } = newSample(SIZE, SIZE);
    const rng = seeded(19);
    paintLabBackground(ctx, SIZE, SIZE, rng);

    const tubeWidth = TUBE_WIDTH;
    const cx = SIZE / 2;
    const left = cx - tubeWidth / 2;
    const right = cx + tubeWidth / 2;
    const top = Math.round((SIZE - TUBE_HEIGHT) / 2);
    const bottom = top + TUBE_HEIGHT;
    const scaleBot = bottom - SCALE_INSET;
    const scaleTop = top + SCALE_INSET;
    const yFor = (ml: number): number => scaleBot - (scaleBot - scaleTop) * (ml / MAX_ML);
    const levelY = yFor(LEVEL_ML);

    // glass tube
    ctx.fillStyle = 'rgb(248,248,250)';
    ctx.fillRect(left, top, tubeWidth, bottom - top);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillRect(left + tubeWidth / 5, top, Math.max(2, tubeWidth / 14), bottom - top);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgb(120,124,130)';
    ctx.strokeRect(left, top, tubeWidth, bottom - top);

    // liquid, symmetric concave curve so P(0.5) equals levelY
    ctx.fillStyle = LIQUID;
    ctx.fillRect(left + 2, levelY + 5, tubeWidth - 4, bottom - levelY - 7);
    ctx.beginPath();
    ctx.moveTo(left + 2, levelY - 8);
    ctx.quadraticCurveTo(cx, levelY + 8, right - 2, levelY - 8);
    ctx.lineTo(right - 2, levelY + 8);
    ctx.lineTo(left + 2, levelY + 8);
    ctx.closePath();
    ctx.fillStyle = 'rgb(58,128,214)';
    ctx.fill();

    // graduation marks: 0 at the bottom, 25 at the top, major every 5 mL
    const fontSize = Math.max(10, Math.round(tubeWidth / 4));
    ctx.font = `bold ${fontSize}px Arial, sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgb(30,30,34)';
    for (let ml = 0; ml <= MAX_ML; ml++) {
      const y = yFor(ml);
      const long = ml % 5 === 0;
      ctx.fillRect(left, y - 1, tubeWidth * (long ? 0.55 : 0.3), 2);
      if (long) {
        ctx.textAlign = 'left';
        ctx.fillText(String(ml), right - tubeWidth * 0.42, y);
      }
    }

    // stopcock silhouette below the tube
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
