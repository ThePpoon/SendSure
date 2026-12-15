import type { Box } from './layout';

/**
 * Draws a solid black box, with its placeholder in white, over every given place on a picture and returns it as a PNG.
 * The picture is redrawn from its pixels, so the covered pixels are really gone (not a layer on top) and nothing of the
 * original file's metadata (location, camera, time) is carried over. Boxes are 0..1 of the picture's width and height.
 */
type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Solid black boxes with the placeholder in white, on a canvas of the given size. */
export function drawBoxes(ctx: Ctx2D, width: number, height: number, boxes: Array<Box & { alias?: string }>): void {
  for (const b of boxes) {
    const x = Math.floor(b.x * width);
    const y = Math.floor(b.y * height);
    const w = Math.ceil(b.w * width);
    const h = Math.ceil(b.h * height);
    ctx.fillStyle = '#000';
    ctx.fillRect(x, y, w, h);
    if (b.alias && h >= 10) {
      ctx.fillStyle = '#fff';
      ctx.font = `${Math.max(8, Math.min(h * 0.55, 28))}px ui-monospace, monospace`;
      ctx.textBaseline = 'middle';
      ctx.fillText(`[${b.alias}]`, x + 4, y + h / 2, Math.max(8, w - 8));
    }
  }
}

export async function burnBoxes(file: Blob, boxes: Array<Box & { alias?: string }>): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  try {
    const canvas = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bmp, 0, 0);
    drawBoxes(ctx, bmp.width, bmp.height, boxes);
    return await canvas.convertToBlob({ type: 'image/png' });
  } finally {
    bmp.close();
  }
}
