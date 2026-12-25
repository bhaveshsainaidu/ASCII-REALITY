import type { AsciiFrame, AsciiGrid } from '../types/ascii';

/** Precomputed sRGB (0..255) -> linear light [0..1] LUT for gamma-correct resampling */
const SRGB_TO_LINEAR = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const s = i / 255;
  SRGB_TO_LINEAR[i] = s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/** 4x4 normalized Bayer matrix centered around 0 ([-0.5, +0.5]) for subtle anti-banding */
const BAYER_4X4 = [
  0 / 16 - 0.5, 8 / 16 - 0.5, 2 / 16 - 0.5, 10 / 16 - 0.5,
  12 / 16 - 0.5, 4 / 16 - 0.5, 14 / 16 - 0.5, 6 / 16 - 0.5,
  3 / 16 - 0.5, 11 / 16 - 0.5, 1 / 16 - 0.5, 9 / 16 - 0.5,
  15 / 16 - 0.5, 7 / 16 - 0.5, 13 / 16 - 0.5, 5 / 16 - 0.5,
];

function linearToSrgbByte(linear: number): number {
  const c = linear <= 0 ? 0 : linear >= 1 ? 1 : linear;
  const s = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(s * 255)));
}

function linearToSrgbFloat(linear: number): number {
  const c = linear <= 0 ? 0 : linear >= 1 ? 1 : linear;
  return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

/** Deterministic spatial hash for reproducible reveal ordering and subtle living seeds */
function hash2d(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export interface ProfilePayload {
  chars: string[];
  coverage: Float32Array;
  vectors: Float32Array;
  edgeX: Float32Array;
  edgeY: Float32Array;
  diag: Float32Array;
  densityOrder: Uint8Array;
  rankOfGlyph: Uint8Array;
  charAspect: number;
  fontFamily: string;
  fontWeight: number;
}

/**
 * Computes optimal grid dimensions preserving the exact source aspect ratio
 * without upscaling tiny images beyond their native pixel column count.
 */
export function computeGridDimensions(
  srcW: number,
  srcH: number,
  charAspect: number,
  maxCells: number
): { cols: number; rows: number } {
  const safeW = Math.max(1, srcW);
  const safeH = Math.max(1, srcH);
  const aspect = safeW / safeH;

  // Target total characters proportional to budget, keeping consistent detail across orientations
  let cols = Math.round(Math.sqrt(maxCells * aspect * charAspect));
  // Never invent unnecessary columns for small source images
  cols = Math.min(cols, safeW);
  cols = Math.max(8, cols);

  let rows = Math.max(1, Math.round(cols / aspect / charAspect));

  // Hard cap total cells while preserving aspect ratio
  if (cols * rows > maxCells) {
    const scale = Math.sqrt(maxCells / (cols * rows));
    cols = Math.max(8, Math.floor(cols * scale));
    rows = Math.max(1, Math.round(cols / aspect / charAspect));
  }

  // Ensure rows doesn't grossly exceed small image height either
  if (rows > safeH) {
    rows = safeH;
    cols = Math.max(8, Math.min(safeW, Math.round(rows * aspect * charAspect)));
  }

  return { cols, rows };
}

export interface ConvertFrameResult {
  glyphs: Uint8Array;
  colors: Uint8Array;
  luminance: Float32Array;
  edges: Float32Array;
}

/**
 * Pure deterministic, full-colour ASCII reconstruction of one RGBA image frame.
 *
 * Pipeline:
 * 1. Exact gamma-aware (linear RGB) area downsampling into cell averages AND
 *    a 3x2 sub-cell luminance/colour grid per character slot.
 * 2. Multi-scale Sobel edge magnitude and orientation computation.
 * 3. Per-cell shape-vector + coverage + edge-orientation glyph matching against
 *    the measured real monospace font profile.
 * 4. Ink-weighted linear-RGB sampling on sharp edges blended cleanly with
 *    exact area-averaged RGB on smooth regions — zero colour grading or AI.
 */
export function convertPixelsToAsciiFrame(
  pixels: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  cols: number,
  rows: number,
  profile: ProfilePayload,
  onProgress?: (fraction: number) => void
): ConvertFrameResult {
  const cellCount = cols * rows;

  // Whole-cell linear RGB & alpha accumulators
  const cellR = new Float32Array(cellCount);
  const cellG = new Float32Array(cellCount);
  const cellB = new Float32Array(cellCount);
  const cellA = new Float32Array(cellCount);
  const cellWsum = new Float32Array(cellCount);

  // 3x2 sub-cell linear RGB accumulators (6 bins per cell)
  const subCount = cellCount * 6;
  const subR = new Float32Array(subCount);
  const subG = new Float32Array(subCount);
  const subB = new Float32Array(subCount);
  const subA = new Float32Array(subCount);
  const subWsum = new Float32Array(subCount);

  // Precompute pixel -> sub-grid column/row indices (fast area binning)
  const subCols = cols * 2;
  const subRows = rows * 3;
  const srcSubX = new Uint16Array(srcW);
  const srcCellX = new Uint16Array(srcW);
  for (let x = 0; x < srcW; x++) {
    const sx = Math.min(subCols - 1, Math.floor(((x + 0.5) * subCols) / srcW));
    srcSubX[x] = sx;
    srcCellX[x] = sx >> 1;
  }

  for (let y = 0; y < srcH; y++) {
    const sy = Math.min(subRows - 1, Math.floor(((y + 0.5) * subRows) / srcH));
    const cy = Math.floor(sy / 3);
    const localY = sy - cy * 3; // 0, 1, 2
    const rowOffset = y * srcW * 4;
    const cellRowOffset = cy * cols;

    for (let x = 0; x < srcW; x++) {
      const idx = rowOffset + x * 4;
      const aByte = pixels[idx + 3] ?? 255;
      const alpha = aByte / 255;

      const rLin = (SRGB_TO_LINEAR[pixels[idx] ?? 0] ?? 0) * alpha;
      const gLin = (SRGB_TO_LINEAR[pixels[idx + 1] ?? 0] ?? 0) * alpha;
      const bLin = (SRGB_TO_LINEAR[pixels[idx + 2] ?? 0] ?? 0) * alpha;

      const cx = srcCellX[x] ?? 0;
      const cIdx = cellRowOffset + cx;
      cellR[cIdx] = (cellR[cIdx] ?? 0) + rLin;
      cellG[cIdx] = (cellG[cIdx] ?? 0) + gLin;
      cellB[cIdx] = (cellB[cIdx] ?? 0) + bLin;
      cellA[cIdx] = (cellA[cIdx] ?? 0) + alpha;
      cellWsum[cIdx] = (cellWsum[cIdx] ?? 0) + 1;

      const localX = (srcSubX[x] ?? 0) & 1;
      const sIdx = cIdx * 6 + localY * 2 + localX;
      subR[sIdx] = (subR[sIdx] ?? 0) + rLin;
      subG[sIdx] = (subG[sIdx] ?? 0) + gLin;
      subB[sIdx] = (subB[sIdx] ?? 0) + bLin;
      subA[sIdx] = (subA[sIdx] ?? 0) + alpha;
      subWsum[sIdx] = (subWsum[sIdx] ?? 0) + 1;
    }

    if (onProgress && (y & 63) === 0) {
      onProgress((y / srcH) * 0.45);
    }
  }

  // Convert accumulated sums into exact linear averages + perceptual luminance
  const cellLumLin = new Float32Array(cellCount);
  const cellLum = new Float32Array(cellCount); // sRGB perceptual [0..1]
  const cellAlpha = new Float32Array(cellCount);
  const subLum = new Float32Array(subCount);

  for (let i = 0; i < cellCount; i++) {
    const w = cellWsum[i] ?? 0;
    if (w > 0) {
      const avgA = (cellA[i] ?? 0) / w;
      cellAlpha[i] = avgA;
      // Un-premultiply color by alpha so transparent edge pixels retain true hue
      const inv = avgA > 0.01 ? 1 / (cellA[i] ?? 1) : 0;
      const r = (cellR[i] ?? 0) * inv;
      const g = (cellG[i] ?? 0) * inv;
      const b = (cellB[i] ?? 0) * inv;
      cellR[i] = r;
      cellG[i] = g;
      cellB[i] = b;

      const yLin = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      cellLumLin[i] = yLin;
      cellLum[i] = linearToSrgbFloat(yLin) * avgA;
    }

    const base = i * 6;
    for (let b = 0; b < 6; b++) {
      const sw = subWsum[base + b] ?? 0;
      if (sw > 0) {
        const sa = (subA[base + b] ?? 0) / sw;
        const inv = sa > 0.01 ? 1 / (subA[base + b] ?? 1) : 0;
        const r = (subR[base + b] ?? 0) * inv;
        const g = (subG[base + b] ?? 0) * inv;
        const bl = (subB[base + b] ?? 0) * inv;
        subR[base + b] = r;
        subG[base + b] = g;
        subB[base + b] = bl;
        subA[base + b] = sa;
        const yLin = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
        subLum[base + b] = linearToSrgbFloat(yLin) * sa;
      } else {
        subLum[base + b] = cellLum[i] ?? 0;
      }
    }
  }

  // Handle sparse sampling on images where cols > srcW/2 or rows > srcH/3 (empty sub-bins)
  for (let i = 0; i < cellCount; i++) {
    if ((cellWsum[i] ?? 0) === 0) {
      const cx = i % cols;
      const cy = Math.floor(i / cols);
      const sx = Math.min(srcW - 1, Math.floor(((cx + 0.5) * srcW) / cols));
      const sy = Math.min(srcH - 1, Math.floor(((cy + 0.5) * srcH) / rows));
      const pIdx = (sy * srcW + sx) * 4;
      const a = (pixels[pIdx + 3] ?? 255) / 255;
      const r = SRGB_TO_LINEAR[pixels[pIdx] ?? 0] ?? 0;
      const g = SRGB_TO_LINEAR[pixels[pIdx + 1] ?? 0] ?? 0;
      const b = SRGB_TO_LINEAR[pixels[pIdx + 2] ?? 0] ?? 0;
      cellR[i] = r;
      cellG[i] = g;
      cellB[i] = b;
      cellAlpha[i] = a;
      const yLin = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      cellLumLin[i] = yLin;
      cellLum[i] = linearToSrgbFloat(yLin) * a;
      for (let k = 0; k < 6; k++) subLum[i * 6 + k] = cellLum[i] ?? 0;
    }
  }

  // Multi-scale Sobel edge detection on perceptual luminance grid
  const edges = new Float32Array(cellCount);
  const edgeDirX = new Float32Array(cellCount);
  const edgeDirY = new Float32Array(cellCount);

  const lumAt = (x: number, y: number): number => {
    const cx = x < 0 ? 0 : x >= cols ? cols - 1 : x;
    const cy = y < 0 ? 0 : y >= rows ? rows - 1 : y;
    return cellLum[cy * cols + cx] ?? 0;
  };

  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      const i = cy * cols + cx;
      const tl = lumAt(cx - 1, cy - 1);
      const tc = lumAt(cx, cy - 1);
      const tr = lumAt(cx + 1, cy - 1);
      const ml = lumAt(cx - 1, cy);
      const mr = lumAt(cx + 1, cy);
      const bl = lumAt(cx - 1, cy + 1);
      const bc = lumAt(cx, cy + 1);
      const br = lumAt(cx + 1, cy + 1);

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const mag = Math.min(1, Math.hypot(gx, gy) * 1.15);
      edges[i] = mag;
      edgeDirX[i] = gx;
      edgeDirY[i] = gy;
    }
  }

  if (onProgress) onProgress(0.6);

  // Match each cell to the optimal real ASCII glyph
  const glyphs = new Uint8Array(cellCount);
  const colors = new Uint8Array(cellCount * 4);
  const { coverage, vectors, edgeX: gEdgeX, edgeY: gEdgeY, diag: gDiag, chars } = profile;
  const gCount = chars.length;

  const targetVec = new Float32Array(6);

  for (let cy = 0; cy < rows; cy++) {
    const bayerRow = (cy & 3) * 4;
    for (let cx = 0; cx < cols; cx++) {
      const i = cy * cols + cx;
      const a = cellAlpha[i] ?? 0;
      const baseLum = cellLum[i] ?? 0;
      const cOff = i * 4;

      // Fully transparent pixels become blank space for crisp transparent PNG cutouts
      if (a < 0.04) {
        glyphs[i] = 0;
        colors[cOff] = 0;
        colors[cOff + 1] = 0;
        colors[cOff + 2] = 0;
        colors[cOff + 3] = 0;
        continue;
      }

      // Very dark pixels (< ~2.2% brightness) stay clean space to avoid noisy dark backgrounds
      if (baseLum < 0.022 && (edges[i] ?? 0) < 0.08) {
        glyphs[i] = 0;
        colors[cOff] = linearToSrgbByte(cellR[i] ?? 0);
        colors[cOff + 1] = linearToSrgbByte(cellG[i] ?? 0);
        colors[cOff + 2] = linearToSrgbByte(cellB[i] ?? 0);
        colors[cOff + 3] = Math.round(a * 255);
        continue;
      }

      // Subtle 4x4 Bayer micro-dither ONLY on character density target (never modifies RGB!)
      // Eliminates stair-step banding and monotonous character repeats across skin/skies.
      const dither = (BAYER_4X4[bayerRow + (cx & 3)] ?? 0) * 0.042;
      // Gentle perceptual curve preserves texture in shadows and highlights faithfully
      const targetCov = Math.max(0.0, Math.min(1.0, Math.pow(Math.max(0, baseLum), 0.92) * 0.96 + 0.02 + dither));

      // Internal 3x2 sub-cell shape vector + internal contrast calculation
      const sBase = i * 6;
      let localMin = 1;
      let localMax = 0;
      for (let b = 0; b < 6; b++) {
        const sv = subLum[sBase + b] ?? baseLum;
        if (sv < localMin) localMin = sv;
        if (sv > localMax) localMax = sv;
      }
      const internalContrast = localMax - localMin;

      // Gently sharpen shape contrast for glyph selection ONLY — preserves eyes, hair, edges
      const shapeBoost = internalContrast > 0.04 ? 1.35 : 0.8;
      for (let b = 0; b < 6; b++) {
        const sv = subLum[sBase + b] ?? baseLum;
        const delta = sv - baseLum;
        targetVec[b] = Math.max(0, Math.min(1, targetCov + delta * shapeBoost));
      }

      // Directional cues combining internal sub-cell gradient and neighborhood Sobel edge
      const intGx =
        ((targetVec[1] ?? 0) + (targetVec[3] ?? 0) + (targetVec[5] ?? 0)) -
        ((targetVec[0] ?? 0) + (targetVec[2] ?? 0) + (targetVec[4] ?? 0));
      const intGy =
        ((targetVec[4] ?? 0) + (targetVec[5] ?? 0)) -
        ((targetVec[0] ?? 0) + (targetVec[1] ?? 0));
      const intDiag =
        ((targetVec[1] ?? 0) + (targetVec[4] ?? 0)) -
        ((targetVec[0] ?? 0) + (targetVec[5] ?? 0));

      const sMag = edges[i] ?? 0;
      const sxAbs = Math.abs(edgeDirX[i] ?? 0);
      const syAbs = Math.abs(edgeDirY[i] ?? 0);
      // +1 = horizontal edge (needs '-'/'_'), -1 = vertical edge (needs '|'/'I')
      const orientCue =
        sxAbs + syAbs > 0.08 ? (syAbs - sxAbs) / (sxAbs + syAbs) : 0;
      // Apply directional edge alignment strictly along real structural contours
      const edgeWeight = sMag > 0.2 ? Math.min(0.06, sMag * 0.075) : 0;
      const diagStrength = Math.abs(intDiag) > 0.16 && sMag > 0.16 ? 0.032 : 0;

      // Start search from g=1 when pixel is clearly visible so dark features stay defined
      const startG = baseLum > 0.055 ? 1 : 0;
      let bestG = 0;
      let bestCost = Infinity;

      const t0 = targetVec[0] ?? 0;
      const t1 = targetVec[1] ?? 0;
      const t2 = targetVec[2] ?? 0;
      const t3 = targetVec[3] ?? 0;
      const t4 = targetVec[4] ?? 0;
      const t5 = targetVec[5] ?? 0;

      for (let g = startG; g < gCount; g++) {
        const dCov = (coverage[g] ?? 0) - targetCov;
        // Strongly anchor overall luminance density so photographic tonal balance holds
        let cost = dCov * dCov * 2.1;

        const vOff = g * 6;
        const d0 = (vectors[vOff] ?? 0) - t0;
        const d1 = (vectors[vOff + 1] ?? 0) - t1;
        const d2 = (vectors[vOff + 2] ?? 0) - t2;
        const d3 = (vectors[vOff + 3] ?? 0) - t3;
        const d4 = (vectors[vOff + 4] ?? 0) - t4;
        const d5 = (vectors[vOff + 5] ?? 0) - t5;
        cost += (d0 * d0 + d1 * d1 + d2 * d2 + d3 * d3 + d4 * d4 + d5 * d5) * 0.36;

        if (edgeWeight > 0) {
          const dOrient = (gEdgeX[g] ?? 0) - orientCue;
          cost += dOrient * dOrient * edgeWeight;
          void gEdgeY;
        }
        if (diagStrength > 0) {
          const dDiag = (gDiag[g] ?? 0) - Math.sign(intDiag) * Math.min(1, Math.abs(intDiag) * 2.2);
          cost += dDiag * dDiag * diagStrength;
        }
        // Subtle boost against using ultra-sparse punctuation on high-energy internal edges
        if (internalContrast > 0.25 && g === 0) {
          cost += 0.25;
        }
        void intGx;
        void intGy;

        if (cost < bestCost) {
          bestCost = cost;
          bestG = g;
        }
      }

      glyphs[i] = bestG;

      // Colour sampling: exact linear-average RGB in flat regions, blended with
      // glyph-ink-weighted sub-cell RGB along crisp coloured edges (e.g. eyes, highlights)
      let outR = cellR[i] ?? 0;
      let outG = cellG[i] ?? 0;
      let outB = cellB[i] ?? 0;

      if (bestG > 0 && internalContrast > 0.09) {
        const vOff = bestG * 6;
        let wSum = 0;
        let wr = 0;
        let wg = 0;
        let wb = 0;
        for (let b = 0; b < 6; b++) {
          const gw = (vectors[vOff + b] ?? 0) * (subA[sBase + b] ?? 0);
          if (gw > 0.001) {
            wr += (subR[sBase + b] ?? 0) * gw;
            wg += (subG[sBase + b] ?? 0) * gw;
            wb += (subB[sBase + b] ?? 0) * gw;
            wSum += gw;
          }
        }
        if (wSum > 0.02) {
          // Gentle blend preserves natural gradients while keeping micro-glints sharp
          const blend = Math.min(0.5, internalContrast * 1.15);
          outR = outR * (1 - blend) + (wr / wSum) * blend;
          outG = outG * (1 - blend) + (wg / wSum) * blend;
          outB = outB * (1 - blend) + (wb / wSum) * blend;
        }
      }

      colors[cOff] = linearToSrgbByte(outR);
      colors[cOff + 1] = linearToSrgbByte(outG);
      colors[cOff + 2] = linearToSrgbByte(outB);
      colors[cOff + 3] = Math.round(a * 255);
    }

    if (onProgress && (cy & 15) === 0) {
      onProgress(0.6 + (cy / rows) * 0.35);
    }
  }

  return { glyphs, colors, luminance: cellLum, edges };
}

/**
 * Generates deterministic reveal schedule (0..1) and per-cell random seeds
 * so Stage 1 coalesces organically along structure & highlights before settling
 * exactly onto the deterministic reconstruction.
 */
export function computeRevealMetadata(
  cols: number,
  rows: number,
  luminance: Float32Array,
  edges: Float32Array
): { revealTimes: Float32Array; seeds: Float32Array } {
  const count = cols * rows;
  const revealTimes = new Float32Array(count);
  const seeds = new Float32Array(count);
  const invCols = 1 / Math.max(1, cols - 1);
  const invRows = 1 / Math.max(1, rows - 1);

  for (let cy = 0; cy < rows; cy++) {
    const ny = cy * invRows - 0.5;
    for (let cx = 0; cx < cols; cx++) {
      const i = cy * cols + cx;
      const nx = cx * invCols - 0.5;
      const dist = Math.min(1, Math.hypot(nx * 1.15, ny * 1.15) * 1.45);
      const seed = hash2d(cx + 17, cy + 53);
      const edgeBias = (edges[i] ?? 0) * 0.16;
      const lumBias = (luminance[i] ?? 0) * 0.12;
      // Sweep gently from center + key structure outward with organic micro-scatter
      const t = dist * 0.52 + (1 - edgeBias) * 0.16 + (1 - lumBias) * 0.1 + seed * 0.22;
      revealTimes[i] = Math.max(0, Math.min(0.86, t * 0.88));
      seeds[i] = seed;
    }
  }

  return { revealTimes, seeds };
}

export function buildAsciiGrid(
  pixels: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  profile: ProfilePayload,
  maxCells: number,
  extraFrames?: Array<{ pixels: Uint8ClampedArray; durationMs: number }>,
  onProgress?: (stage: string, percent: number) => void
): AsciiGrid {
  const t0 = performance.now();
  const { cols, rows } = computeGridDimensions(srcW, srcH, profile.charAspect, maxCells);

  onProgress?.('Sampling colour & luminance…', 8);
  const primary = convertPixelsToAsciiFrame(
    pixels,
    srcW,
    srcH,
    cols,
    rows,
    profile,
    (f) => onProgress?.(f < 0.46 ? 'Resampling in linear RGB…' : 'Matching typographic structure…', Math.round(8 + f * 80))
  );

  onProgress?.('Building reveal choreography…', 90);
  const { revealTimes, seeds } = computeRevealMetadata(cols, rows, primary.luminance, primary.edges);

  let frames: AsciiFrame[] | undefined;
  if (extraFrames && extraFrames.length > 0) {
    frames = [];
    const total = extraFrames.length;
    for (let f = 0; f < total; f++) {
      const ef = extraFrames[f];
      if (!ef) continue;
      const converted = convertPixelsToAsciiFrame(
        ef.pixels,
        srcW,
        srcH,
        cols,
        rows,
        profile
      );
      frames.push({
        glyphs: converted.glyphs,
        colors: converted.colors,
        luminance: converted.luminance,
        durationMs: Math.max(30, ef.durationMs),
      });
      onProgress?.(`Encoding animated frame ${f + 1}/${total}…`, Math.round(90 + (f / total) * 8));
    }
  }

  const processingMs = Math.round(performance.now() - t0);
  onProgress?.('Finalizing artwork…', 100);

  return {
    cols,
    rows,
    sourceWidth: srcW,
    sourceHeight: srcH,
    aspectRatio: srcW / srcH,
    charAspect: profile.charAspect,
    glyphs: primary.glyphs,
    colors: primary.colors,
    luminance: primary.luminance,
    edges: primary.edges,
    revealTimes,
    seeds,
    chars: profile.chars,
    densityOrder: profile.densityOrder,
    rankOfGlyph: profile.rankOfGlyph,
    fontFamily: profile.fontFamily,
    fontWeight: profile.fontWeight,
    processingMs,
    frames,
  };
}
