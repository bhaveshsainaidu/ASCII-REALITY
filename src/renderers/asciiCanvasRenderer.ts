import type { AnimationMode, AsciiGrid } from '../types/ascii';
import { evaluateCellAnimation, REVEAL_DURATION_SEC } from './animationModel';
import { clamp, rgbToHex } from '../utils/format';

export const DEFAULT_BG_HEX = '#08080a';

export interface RenderFrameOptions {
  mode: AnimationMode;
  elapsedSec: number;
  revealCompleted: boolean;
  backgroundColor: string;
  transparent?: boolean;
  /** Optional override frame index for animated GIF inputs */
  sourceFrameIndex?: number;
}

/**
 * Draws the ASCII grid using actual Canvas 2D `fillText` glyphs directly from
 * the local monospace font. Zero photographic underlay is ever rendered.
 */
export function renderAsciiToCanvas(
  canvas: HTMLCanvasElement,
  grid: AsciiGrid,
  targetPixelWidth: number,
  options: RenderFrameOptions
): void {
  const { cols, rows, charAspect, chars, fontFamily, fontWeight, densityOrder, rankOfGlyph } = grid;
  const activeFrame =
    options.sourceFrameIndex !== undefined && grid.frames && grid.frames[options.sourceFrameIndex]
      ? grid.frames[options.sourceFrameIndex]
      : undefined;

  const glyphs = activeFrame?.glyphs ?? grid.glyphs;
  const colors = activeFrame?.colors ?? grid.colors;
  const luminance = activeFrame?.luminance ?? grid.luminance;
  const { edges, revealTimes, seeds } = grid;

  // Compute exact cell size preserving source aspect ratio
  const cellW = Math.max(1, targetPixelWidth / cols);
  const cellH = cellW * charAspect;
  const finalW = Math.max(1, Math.round(cols * cellW));
  const finalH = Math.max(1, Math.round(rows * cellH));

  if (canvas.width !== finalW || canvas.height !== finalH) {
    canvas.width = finalW;
    canvas.height = finalH;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable for rendering.');
  }

  if (options.transparent) {
    ctx.clearRect(0, 0, finalW, finalH);
  } else {
    ctx.fillStyle = options.backgroundColor;
    ctx.fillRect(0, 0, finalW, finalH);
  }

  // Match font size precisely to measured line height ratio (0.96)
  const fontSize = cellH / 0.96;
  ctx.font = `${fontWeight} ${fontSize.toFixed(2)}px ${fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const isStatic = options.mode === 'static';
  const revealDone = options.revealCompleted || options.elapsedSec >= REVEAL_DURATION_SEC;

  // Fast path for exact deterministic static rendering — batch fillStyle changes minimally
  let lastStyle = '';

  for (let cy = 0; cy < rows; cy++) {
    const baseY = (cy + 0.52) * cellH;
    const rowOff = cy * cols;

    for (let cx = 0; cx < cols; cx++) {
      const i = rowOff + cx;
      const gIdx = glyphs[i] ?? 0;
      if (gIdx === 0) continue;

      const cOff = i * 4;
      const r0 = colors[cOff] ?? 0;
      const g0 = colors[cOff + 1] ?? 0;
      const b0 = colors[cOff + 2] ?? 0;
      const a0 = (colors[cOff + 3] ?? 255) / 255;
      if (a0 < 0.02) continue;

      const baseX = (cx + 0.5) * cellW;

      if (isStatic) {
        const style =
          a0 < 0.995 ? `rgba(${r0},${g0},${b0},${a0.toFixed(3)})` : rgbToHex(r0, g0, b0);
        if (style !== lastStyle) {
          ctx.fillStyle = style;
          lastStyle = style;
        }
        ctx.fillText(chars[gIdx] ?? ' ', baseX, baseY);
      } else {
        const anim = evaluateCellAnimation(
          options.mode,
          options.elapsedSec,
          revealDone,
          cx,
          cy,
          cols,
          rows,
          gIdx,
          revealTimes[i] ?? 0,
          seeds[i] ?? 0,
          luminance[i] ?? 0,
          edges[i] ?? 0,
          densityOrder,
          rankOfGlyph,
          chars,
          cellW,
          cellH
        );
        if (anim.alpha < 0.02 || anim.glyphIndex === 0) continue;

        const r = clamp(Math.round(r0 * anim.lumMult), 0, 255);
        const g = clamp(Math.round(g0 * anim.lumMult), 0, 255);
        const b = clamp(Math.round(b0 * anim.lumMult), 0, 255);
        const alpha = a0 * anim.alpha;

        const style =
          alpha < 0.995 ? `rgba(${r},${g},${b},${alpha.toFixed(3)})` : rgbToHex(r, g, b);
        if (style !== lastStyle) {
          ctx.fillStyle = style;
          lastStyle = style;
        }
        ctx.fillText(chars[anim.glyphIndex] ?? ' ', baseX + anim.offsetX, baseY + anim.offsetY);
      }
    }
  }
}

/**
 * Computes a crisp high-resolution export pixel width preserving aspect ratio
 * while respecting browser canvas dimension/memory limits.
 */
export function computeExportWidth(grid: AsciiGrid, minCellPx = 11, maxEdgePx = 3840): number {
  const idealWidth = grid.cols * minCellPx;
  const maxByHeight = maxEdgePx * grid.aspectRatio;
  const capped = Math.min(idealWidth, maxEdgePx, maxByHeight);
  return Math.max(Math.min(grid.cols * 6, maxEdgePx), Math.round(capped));
}
