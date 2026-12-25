import type { AsciiGrid } from '../types/ascii';
import { rgbToHex } from '../utils/format';

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface SvgExportOptions {
  transparentBg: boolean;
  backgroundColor: string;
}

/**
 * Generates a pure scalable vector SVG containing actual `<text>` glyphs and
 * individual character colours (coalescing adjacent identical-colour runs via
 * `<tspan>` to keep file sizes lean while remaining 100% real text).
 * Zero rasterized photographic layers are included.
 */
export function buildAsciiSvg(grid: AsciiGrid, options: SvgExportOptions): string {
  const { cols, rows, charAspect, glyphs, colors, chars, fontFamily, fontWeight } = grid;
  const cellW = 10;
  const cellH = +(cellW * charAspect).toFixed(3);
  const fontSize = +(cellH / 0.96).toFixed(3);
  const width = +(cols * cellW).toFixed(2);
  const height = +(rows * cellH).toFixed(2);

  const safeFamily = fontFamily.replace(/"/g, "'");
  const lines: string[] = [];

  lines.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Full-colour ASCII reconstruction by ASCII REALITY">`
  );
  if (!options.transparentBg) {
    lines.push(`<rect width="100%" height="100%" fill="${options.backgroundColor}"/>`);
  }

  lines.push(
    `<g font-family="${safeFamily}" font-weight="${fontWeight}" font-size="${fontSize}px" text-anchor="start" xml:space="preserve" text-rendering="geometricPrecision">`
  );

  for (let cy = 0; cy < rows; cy++) {
    const rowOff = cy * cols;
    const y = +((cy + 0.8) * cellH).toFixed(2);

    // Emit contiguous same-colour glyph runs anchored at exact column X for drift-free alignment
    let runText = '';
    let runColor = '';
    let runAlpha = 1;
    let runStartCol = 0;
    const tspans: string[] = [];

    const flush = () => {
      if (!runText) return;
      const x = +(runStartCol * cellW).toFixed(2);
      const opacityAttr = runAlpha < 0.99 ? ` fill-opacity="${runAlpha.toFixed(2)}"` : '';
      const textLenAttr =
        runText.length > 1
          ? ` textLength="${+(runText.length * cellW).toFixed(2)}" lengthAdjust="spacing"`
          : '';
      tspans.push(
        `<tspan x="${x}" fill="${runColor}"${opacityAttr}${textLenAttr}>${escapeXml(runText)}</tspan>`
      );
      runText = '';
    };

    for (let cx = 0; cx < cols; cx++) {
      const i = rowOff + cx;
      const gIdx = glyphs[i] ?? 0;
      const cOff = i * 4;
      const a = (colors[cOff + 3] ?? 255) / 255;

      if (gIdx === 0 || a < 0.04) {
        flush();
        continue;
      }

      const hex = rgbToHex(colors[cOff] ?? 0, colors[cOff + 1] ?? 0, colors[cOff + 2] ?? 0);
      const ch = chars[gIdx] ?? ' ';

      if (runText && hex === runColor && Math.abs(a - runAlpha) < 0.03) {
        runText += ch;
      } else {
        flush();
        runStartCol = cx;
        runColor = hex;
        runAlpha = a;
        runText = ch;
      }
    }
    flush();

    if (tspans.length > 0) {
      lines.push(`<text y="${y}">${tspans.join('')}</text>`);
    }
  }

  lines.push('</g>');
  lines.push('</svg>');
  return lines.join('\n');
}
