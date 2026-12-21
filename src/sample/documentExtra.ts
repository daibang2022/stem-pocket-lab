import type { SampleSpec } from '../core/lensTypes';
import { newSample, paintNoise, paintWood, seeded } from './sampleUtils';

const SIZE = 512;

function traceCurvedSheet(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.moveTo(48, 52);
  ctx.quadraticCurveTo(250, 50, 448, 86);
  ctx.lineTo(472, 466);
  ctx.quadraticCurveTo(268, 432, 64, 434);
  ctx.closePath();
}

/**
 * Second document preset: curled perspective sheet with curved text lines and directional
 * phone shadow over a wooden desk, activating both `doc_dewarp` and `doc_clean` on click.
 */
export const shadowDocumentSample: SampleSpec = {
  label: 'Ảnh mẫu 2: trang cong có bóng đổ (nắn + làm sạch)',
  params: { dewarp: true, clean: true },
  make(): HTMLCanvasElement {
    const { canvas, ctx } = newSample(SIZE, SIZE);
    const rng = seeded(24);
    paintWood(ctx, SIZE, SIZE, rng);

    // cast shadow under the sheet
    ctx.save();
    ctx.translate(9, 13);
    if ('filter' in ctx) ctx.filter = 'blur(10px)';
    traceCurvedSheet(ctx);
    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.fill();
    ctx.restore();

    traceCurvedSheet(ctx);
    ctx.fillStyle = 'rgb(248,248,244)';
    ctx.fill();

    // clipped curved text rows + uneven shadow lighting
    ctx.save();
    traceCurvedSheet(ctx);
    ctx.clip();
    ctx.fillStyle = 'rgb(30,36,48)';
    ctx.fillRect(92, 92, 260, 14);
    for (let row = 0; row < 12; row++) {
      const yBase = 130 + row * 24;
      let x = 86;
      while (x < 425) {
        const word = rng.int(18, 62);
        const arc = Math.sin(((x - 86) / 340) * Math.PI) * -9;
        if (rng.next() > 0.14) ctx.fillRect(x, yBase + arc, word, 5);
        x += word + 10;
      }
    }
    const shade = ctx.createLinearGradient(60, 50, 470, 460);
    shade.addColorStop(0, 'rgba(0,0,0,0.02)');
    shade.addColorStop(0.45, 'rgba(0,0,0,0.08)');
    shade.addColorStop(1, 'rgba(18,22,30,0.42)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.restore();

    paintNoise(ctx, SIZE, SIZE, 2, rng);
    return canvas;
  },
};
