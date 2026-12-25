import type { AnimationMode } from '../types/ascii';

export const REVEAL_DURATION_SEC = 2.55;

/** Density-ordered fallback ramp characters used strictly during the Stage 1 reveal resolve */
const REVEAL_CYCLE_CHARS = ['.', ':', '-', '=', '+', '*', '#'];

export interface CellAnimState {
  glyphIndex: number;
  alpha: number;
  lumMult: number;
  offsetX: number; // In units of cellWidth
  offsetY: number; // In units of cellHeight
}

/**
 * Deterministic, identity-safe animation state for a single ASCII cell.
 *
 * Guarantees:
 * - Never alters underlying source image identity, expressions, or proportions.
 * - Stage 1 converges exactly to the static ASCII glyph and RGB colour.
 * - Stage 2 'static' returns zero offset, alpha=1, lumMult=1, exact glyphIndex.
 */
export function evaluateCellAnimation(
  mode: AnimationMode,
  elapsedSec: number,
  revealCompleted: boolean,
  cx: number,
  cy: number,
  cols: number,
  rows: number,
  targetGlyph: number,
  revealTime: number,
  seed: number,
  luminance: number,
  edgeMag: number,
  densityOrder: Uint8Array,
  rankOfGlyph: Uint8Array,
  chars: string[],
  cellW: number,
  cellH: number
): CellAnimState {
  const out: CellAnimState = {
    glyphIndex: targetGlyph,
    alpha: 1,
    lumMult: 1,
    offsetX: 0,
    offsetY: 0,
  };

  if (mode === 'static' || targetGlyph === 0) {
    return out;
  }

  // Stage 1: Cinematic ASCII Reveal
  if (!revealCompleted) {
    const progress = elapsedSec / REVEAL_DURATION_SEC;
    if (progress < 1) {
      const local = (progress - revealTime) / 0.24;
      if (local <= 0) {
        out.alpha = 0;
        out.glyphIndex = 0;
        return out;
      }
      if (local < 1) {
        const eased = 1 - Math.pow(1 - local, 3);
        out.alpha = eased;
        // Resolve through 2–3 sparser ASCII glyphs before locking cleanly onto targetGlyph
        if (local < 0.72) {
          const cycleIdx = Math.min(
            REVEAL_CYCLE_CHARS.length - 1,
            Math.floor(local * REVEAL_CYCLE_CHARS.length * 1.15 + seed * 1.5) % REVEAL_CYCLE_CHARS.length
          );
          const ch = REVEAL_CYCLE_CHARS[cycleIdx] ?? '.';
          const mapped = chars.indexOf(ch);
          if (mapped >= 0) out.glyphIndex = mapped;
        }
        out.offsetY = (1 - eased) * cellH * 0.22 * (seed > 0.5 ? 1 : -1);
        out.lumMult = 0.88 + 0.16 * Math.sin(local * Math.PI);
        return out;
      }
    }
  }

  // Stage 2: Subtle Living Typography
  const livingTime = Math.max(0, elapsedSec - (revealCompleted ? 0 : REVEAL_DURATION_SEC));
  const nx = cx / Math.max(1, cols - 1);
  const ny = cy / Math.max(1, rows - 1);
  const totalRanks = densityOrder.length;
  const baseRank = rankOfGlyph[targetGlyph] ?? 0;

  if (mode === 'living') {
    // Controlled luminance shimmer (never pushes hues or breaks facial structure)
    const shimmer = Math.sin(livingTime * 1.85 + seed * 28.0) * 0.045;
    // Soft diagonal ambient highlight band
    const bandPos = (livingTime * 0.16) % 2.4 - 0.7;
    const bandDist = Math.abs(nx * 0.8 + ny * 0.45 - bandPos);
    const bandGlow = bandDist < 0.2 ? Math.cos((bandDist / 0.2) * (Math.PI * 0.5)) * 0.065 * (0.4 + luminance * 0.6) : 0;
    out.lumMult = 1 + shimmer + bandGlow;

    // Ultra-subtle micro movement (< 3% of glyph cell)
    out.offsetX = Math.sin(livingTime * 0.9 + ny * 6.0 + seed * 12.0) * cellW * 0.022;
    out.offsetY = Math.cos(livingTime * 0.75 + nx * 6.0 + seed * 10.0) * cellH * 0.016;

    // Very rare, restrained single-step character transition on midtone non-edge cells
    if (edgeMag < 0.25 && luminance > 0.12 && luminance < 0.85) {
      const pulse = Math.sin(livingTime * 2.1 + seed * 190.0);
      if (pulse > 0.992 && baseRank > 2 && baseRank < totalRanks - 2) {
        const nextIdx = densityOrder[baseRank + (seed > 0.5 ? 1 : -1)];
        if (nextIdx !== undefined) out.glyphIndex = nextIdx;
      }
    }
  } else if (mode === 'drift') {
    out.offsetX = Math.sin(livingTime * 1.25 + ny * 8.0 + seed * 14.0) * cellW * 0.065;
    out.offsetY = Math.cos(livingTime * 1.05 + nx * 7.5 + seed * 11.0) * cellH * 0.048;
    out.lumMult = 1 + Math.sin(livingTime * 1.4 + seed * 20.0) * 0.025;
  } else if (mode === 'shimmer') {
    const wave = (livingTime * 0.26) % 2.2 - 0.6;
    const dist = Math.abs(nx * 0.75 + ny * 0.55 - wave);
    const sweep = dist < 0.22 ? Math.cos((dist / 0.22) * Math.PI * 0.5) * 0.12 * (0.3 + luminance * 0.7) : 0;
    const twinkle = Math.sin(livingTime * 3.1 + seed * 64.0) * 0.055;
    out.lumMult = 1 + sweep + twinkle;
  } else if (mode === 'wave') {
    const w = Math.sin(nx * 9.0 + ny * 4.5 - livingTime * 2.2);
    out.offsetY = w * cellH * 0.04;
    out.lumMult = 1 + w * 0.045;
    if (w > 0.84 && edgeMag < 0.3 && baseRank > 1 && baseRank < totalRanks - 2) {
      const shifted = densityOrder[Math.min(totalRanks - 1, baseRank + 1)];
      if (shifted !== undefined) out.glyphIndex = shifted;
    } else if (w < -0.84 && edgeMag < 0.3 && baseRank > 2) {
      const shifted = densityOrder[Math.max(1, baseRank - 1)];
      if (shifted !== undefined) out.glyphIndex = shifted;
    }
  } else if (mode === 'glitch') {
    // Very restrained horizontal micro-band jitter every ~4.5 seconds
    const cycle = livingTime % 4.6;
    if (cycle > 4.28 && cycle < 4.46) {
      const bandHash = Math.floor(livingTime * 12) + Math.floor(cy / 3) * 17;
      const trigger = Math.abs(Math.sin(bandHash * 12.9898) * 43758.5453) % 1;
      if (trigger > 0.86) {
        const dir = trigger > 0.93 ? 1 : -1;
        out.offsetX = dir * cellW * 0.55;
        out.lumMult = 1.09;
        if (trigger > 0.96 && baseRank > 2 && baseRank < totalRanks - 2) {
          const shifted = densityOrder[baseRank + dir];
          if (shifted !== undefined) out.glyphIndex = shifted;
        }
      }
    }
  }

  return out;
}
