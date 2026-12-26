import { visible } from '../screen/visible.ts';

/** A real domain can have 253 characters. More than this would be too small to read. */
const MAX_CHARACTERS = 60;
/** Between the text and the sides of the sheet, as a share of its width. */
const SIDE = 0.04;
/** A short domain does not grow over the height of the margin. */
const MAX_SHARE_OF_HEIGHT = 0.62;

/** The domain comes from the email, so from a possible attacker: hidden characters are shown. */
export function watermarkText(host: string): string {
  const characters = [...visible(host)];
  if (characters.length <= MAX_CHARACTERS) return characters.join('');
  return `${characters.slice(0, MAX_CHARACTERS - 1).join('')}\u2026`;
}

/** White letters on black, a little soft like wire pressed in wet pulp. Sizes are CSS pixels. */
export function drawWatermark(
  host: string,
  width: number,
  height: number,
  fontFamily: string,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const pen = canvas.getContext('2d');
  if (!pen) return canvas;
  pen.fillRect(0, 0, canvas.width, canvas.height);

  const text = watermarkText(host);
  const font = (size: number) => `700 ${size}px ${fontFamily}`;
  pen.font = font(100);
  const widthAt100 = pen.measureText(text).width;
  const largest = height * MAX_SHARE_OF_HEIGHT;
  const size = Math.min((100 * width * (1 - 2 * SIDE)) / Math.max(widthAt100, 1), largest);

  pen.font = font(size);
  pen.direction = 'ltr';
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillStyle = 'white';
  // Safari has no blur here, so eight faint copies around the same place do the same.
  pen.globalAlpha = 1 / 8;
  pen.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * 2 * Math.PI;
    pen.fillText(text, width / 2 + 0.7 * Math.cos(angle), height * 0.46 + 0.7 * Math.sin(angle));
  }
  return canvas;
}
