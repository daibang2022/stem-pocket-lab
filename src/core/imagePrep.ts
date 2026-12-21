/** RGB→NCHW preprocessing (ImageNet normalisation) and canvas helpers shared by every lens. */

export const IMAGENET_MEAN = [0.485, 0.456, 0.406] as const;
export const IMAGENET_STD = [0.229, 0.224, 0.225] as const;

/** Photos are downscaled to this (long side) before any processing to keep canvases light. */
export const MAX_WORKING_SIDE = 1280;

export type ImageSource = File | Blob | HTMLCanvasElement | ImageBitmap | HTMLImageElement | string;

export function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export function fitWithin(width: number, height: number, maxSide = MAX_WORKING_SIDE): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function ctx2d(canvas: HTMLCanvasElement, readOften = false): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', readOften ? { willReadFrequently: true } : undefined);
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ Canvas 2D.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return ctx;
}

export function readImageData(source: HTMLCanvasElement | ImageData): ImageData {
  if (source instanceof ImageData) return source;
  return ctx2d(source, true).getImageData(0, 0, source.width, source.height);
}

/** Draws `source` stretched onto a new canvas of exactly `width × height` (the models were trained on direct resize). */
export function resizeForModel(source: CanvasImageSource, size: readonly [number, number]): HTMLCanvasElement {
  const canvas = createCanvas(size[0], size[1]);
  ctx2d(canvas).drawImage(source, 0, 0, size[0], size[1]);
  return canvas;
}

/** Pixels in [0..255] → float32 NCHW with ImageNet mean/std normalisation. */
export function toNCHW(source: HTMLCanvasElement | ImageData, mean = IMAGENET_MEAN, std = IMAGENET_STD): Float32Array {
  const { data, width, height } = readImageData(source);
  const pixels = width * height;
  const out = new Float32Array(3 * pixels);
  for (let c = 0; c < 3; c++) {
    const m = mean[c];
    const s = std[c];
    const base = c * pixels;
    for (let i = 0; i < pixels; i++) out[base + i] = (data[i * 4 + c] / 255 - m) / s;
  }
  return out;
}

export function cloneCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = createCanvas(source.width, source.height);
  ctx2d(canvas).drawImage(source, 0, 0);
  return canvas;
}

export function flipHorizontal(source: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = createCanvas(source.width, source.height);
  const ctx = ctx2d(canvas);
  ctx.translate(source.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(source, 0, 0);
  return canvas;
}

/** Decodes any supported source (honouring EXIF orientation) into a working canvas. */
export async function decodeToCanvas(source: ImageSource): Promise<HTMLCanvasElement> {
  if (source instanceof HTMLCanvasElement) return cloneCanvas(source);
  const bitmap = await toDrawable(source);
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height);
    const canvas = createCanvas(width, height);
    ctx2d(canvas).drawImage(bitmap, 0, 0, width, height);
    return canvas;
  } finally {
    if ('close' in bitmap) bitmap.close();
  }
}

async function toDrawable(source: Exclude<ImageSource, HTMLCanvasElement>): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof source !== 'string' && typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(source, { imageOrientation: 'from-image' });
    } catch {
      // fall through to <img> for formats createImageBitmap rejects (or browsers without it)
    }
  }
  if (typeof source === 'string') return loadHtmlImage(source);
  if (!(source instanceof Blob)) throw new Error('Không đọc được ảnh (nguồn ảnh không được hỗ trợ).');
  const url = URL.createObjectURL(source);
  try {
    return await loadHtmlImage(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Không đọc được ảnh (định dạng không được hỗ trợ hoặc file bị lỗi).'));
    img.src = url;
  });
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png', quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Không thể xuất ảnh PNG.'))), type, quality);
  });
}

/** Small JPEG data URL used for history thumbnails (localStorage friendly). */
export async function thumbnailDataUrl(canvas: HTMLCanvasElement, maxSide = 360): Promise<string> {
  const { width, height } = fitWithin(canvas.width, canvas.height, maxSide);
  return resizeForModel(canvas, [width, height]).toDataURL('image/jpeg', 0.82);
}
