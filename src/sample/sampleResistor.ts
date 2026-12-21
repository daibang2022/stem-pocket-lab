import type { SampleSpec } from '../core/lensTypes';
import { cylinderGradient, deg, newSample, paintNoise, paintWood, rgb, roundRect, seeded, type Rgb } from './sampleUtils';

const BODY: Rgb = [222, 198, 150];
const BROWN: Rgb = [110, 60, 30];
const BLACK: Rgb = [25, 25, 25];
const RED: Rgb = [200, 30, 30];
const GOLD: Rgb = [200, 160, 70];

/**
 * Synthetic resistor lying at ~60° on a wooden desk: brown-black-red-gold = 1 kΩ ±5%.
 * The body is deliberately long and slim (≈3.4:1) and clearly tilted: with this
 * geometry the keypoint model is confident and the band slots line up with the
 * strip it crops (short, fat or perfectly horizontal bodies are its weak spot).
 * Probed offline: every band reads with ≥ 0.9 probability in both crop orientations.
 */
export const resistorSample: SampleSpec = {
  label: 'Ảnh mẫu: điện trở 1 kΩ (nâu · đen · đỏ · vàng kim)',
  params: { orientation: 'auto', widthScale: 1, manual: null },
  make(): HTMLCanvasElement {
    const { canvas, ctx } = newSample(640, 480);
    const rng = seeded(21);
    paintWood(ctx, canvas.width, canvas.height, rng);

    const bodyLength = 240;
    const bodyHeight = 70;
    const bandWidth = 16;
    ctx.save();
    ctx.translate(canvas.width / 2 + rng.int(-12, 12), canvas.height / 2 + rng.int(-10, 10));
    ctx.rotate(deg(-60));

    // leads
    ctx.lineCap = 'round';
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgb(140,142,148)';
    ctx.beginPath();
    ctx.moveTo(-205, 0);
    ctx.lineTo(-bodyLength / 2 + 4, 0);
    ctx.moveTo(bodyLength / 2 - 4, 0);
    ctx.lineTo(205, 0);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgb(214,215,220)';
    ctx.beginPath();
    ctx.moveTo(-205, -2);
    ctx.lineTo(-bodyLength / 2 + 4, -2);
    ctx.moveTo(bodyLength / 2 - 4, -2);
    ctx.lineTo(205, -2);
    ctx.stroke();

    // soft drop shadow
    ctx.save();
    if ('filter' in ctx) ctx.filter = 'blur(7px)';
    ctx.fillStyle = 'rgba(0,0,0,0.43)';
    roundRect(ctx, -bodyLength / 2 + 8, -bodyHeight / 2 + 10, bodyLength, bodyHeight, bodyHeight / 2);
    ctx.fill();
    ctx.restore();

    // body + bands, clipped to the capsule shape
    const left = -bodyLength / 2;
    const top = -bodyHeight / 2;
    roundRect(ctx, left, top, bodyLength, bodyHeight, bodyHeight / 2);
    ctx.fillStyle = cylinderGradient(ctx, top, bodyHeight, BODY);
    ctx.fill();
    ctx.save();
    roundRect(ctx, left, top, bodyLength, bodyHeight, bodyHeight / 2);
    ctx.clip();
    const bands: Array<[number, Rgb]> = [
      [0.14, BROWN],
      [0.27, BLACK],
      [0.4, RED],
      [0.8, GOLD],
    ];
    for (const [at, color] of bands) {
      const x = left + bodyLength * at;
      ctx.fillStyle = cylinderGradient(ctx, top, bodyHeight, color);
      ctx.fillRect(x - bandWidth / 2, top, bandWidth, bodyHeight);
    }
    // faint specular highlight
    const gloss = ctx.createLinearGradient(0, top, 0, top + bodyHeight);
    gloss.addColorStop(0.2, 'rgba(255,255,255,0)');
    gloss.addColorStop(0.42, 'rgba(255,255,255,0.16)');
    gloss.addColorStop(0.6, 'rgba(255,255,255,0)');
    ctx.fillStyle = gloss;
    ctx.fillRect(left, top, bodyLength, bodyHeight);
    ctx.restore();
    roundRect(ctx, left, top, bodyLength, bodyHeight, bodyHeight / 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = rgb([92, 76, 52]);
    ctx.stroke();
    ctx.restore();

    // light grain over everything so gradients are not perfectly clean
    paintNoise(ctx, canvas.width, canvas.height, 2.5, rng);
    return canvas;
  },
};
