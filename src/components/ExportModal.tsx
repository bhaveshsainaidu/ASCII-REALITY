import { useCallback, useEffect, useRef, useState } from 'react';
import type { AnimationMode, AsciiGrid, ExportFormat } from '../types/ascii';
import {
  computeExportWidth,
  DEFAULT_BG_HEX,
  renderAsciiToCanvas,
} from '../renderers/asciiCanvasRenderer';
import { buildAsciiSvg } from '../renderers/svgExporter';
import { exportAsciiGif } from '../engine/gifEncoder';
import { canvasToBlob, triggerBlobDownload } from '../utils/download';
import { formatBytes, sanitizeFilename } from '../utils/format';

interface ExportModalProps {
  grid: AsciiGrid;
  sourceName: string;
  currentMode: AnimationMode;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

const FORMATS: Array<{ id: ExportFormat; label: string; desc: string }> = [
  { id: 'png', label: 'PNG', desc: 'Hi-res lossless' },
  { id: 'jpeg', label: 'JPEG', desc: 'Compact colour' },
  { id: 'svg', label: 'SVG', desc: 'Vector <text>' },
  { id: 'gif', label: 'GIF', desc: 'Animated loop' },
];

export function ExportModal({
  grid,
  sourceName,
  currentMode,
  onClose,
  onSuccess,
}: ExportModalProps) {
  const [format, setFormat] = useState<ExportFormat>('png');
  const [transparentBg, setTransparentBg] = useState(false);
  const [includeRevealInGif, setIncludeRevealInGif] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [gifProgress, setGifProgress] = useState<{ percent: number; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const isExportingRef = useRef(false);
  isExportingRef.current = isExporting;

  const exportWidth = computeExportWidth(grid, 11, 3840);
  const exportHeight = Math.round(exportWidth / grid.aspectRatio);
  const gifMode: AnimationMode = currentMode === 'static' ? 'living' : currentMode;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isExportingRef.current) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleExport = useCallback(async () => {
    setError(null);
    setIsExporting(true);
    setGifProgress(null);

    const baseName = sanitizeFilename(sourceName);

    try {
      if (format === 'png' || format === 'jpeg') {
        const canvas = document.createElement('canvas');
        try {
          renderAsciiToCanvas(canvas, grid, exportWidth, {
            mode: 'static',
            elapsedSec: 0,
            revealCompleted: true,
            backgroundColor: DEFAULT_BG_HEX,
            transparent: format === 'png' && transparentBg,
          });
          const mime = format === 'png' ? 'image/png' : 'image/jpeg';
          const quality = format === 'jpeg' ? 0.92 : undefined;
          const blob = await canvasToBlob(canvas, mime, quality);
          const ext = format === 'png' ? 'png' : 'jpg';
          triggerBlobDownload(blob, `${baseName}-ascii.${ext}`);
          onSuccess(`Exported ${ext.toUpperCase()} (${formatBytes(blob.size)}) locally.`);
          onClose();
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }
      } else if (format === 'svg') {
        const svgMarkup = buildAsciiSvg(grid, {
          transparentBg,
          backgroundColor: DEFAULT_BG_HEX,
        });
        const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
        triggerBlobDownload(blob, `${baseName}-ascii.svg`);
        onSuccess(`Exported scalable SVG (${formatBytes(blob.size)}) locally.`);
        onClose();
      } else if (format === 'gif') {
        const controller = new AbortController();
        abortRef.current = controller;
        const blob = await exportAsciiGif(grid, {
          mode: gifMode,
          includeReveal: includeRevealInGif,
          backgroundColor: DEFAULT_BG_HEX,
          signal: controller.signal,
          onProgress: (percent, label) => setGifProgress({ percent, label }),
        });
        triggerBlobDownload(blob, `${baseName}-ascii.gif`);
        onSuccess(`Exported animated GIF (${formatBytes(blob.size)}) locally.`);
        onClose();
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('Export cancelled.');
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Export failed unexpectedly. Please try another format.'
        );
      }
    } finally {
      setIsExporting(false);
      setGifProgress(null);
      abortRef.current = null;
    }
  }, [
    format,
    transparentBg,
    includeRevealInGif,
    grid,
    sourceName,
    exportWidth,
    gifMode,
    onClose,
    onSuccess,
  ]);

  const handleCopyPlainText = useCallback(async () => {
    try {
      const rows: string[] = [];
      for (let cy = 0; cy < grid.rows; cy++) {
        let line = '';
        const off = cy * grid.cols;
        for (let cx = 0; cx < grid.cols; cx++) {
          line += grid.chars[grid.glyphs[off + cx] ?? 0] ?? ' ';
        }
        rows.push(line);
      }
      await navigator.clipboard.writeText(rows.join('\n'));
      onSuccess('Copied plain ASCII characters to clipboard.');
    } catch {
      setError('Clipboard permission unavailable. Use SVG/PNG export instead.');
    }
  }, [grid, onSuccess]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isExporting) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <h2 id="export-modal-title" className="modal-title">
            Export artwork
          </h2>
          <button
            type="button"
            className="btn btn--quiet btn--sm"
            onClick={() => {
              if (isExporting) {
                abortRef.current?.abort();
              } else {
                onClose();
              }
            }}
            aria-label="Close export dialog"
          >
            {isExporting ? 'Cancel' : 'Close'}
          </button>
        </div>

        <div className="modal-body">
          <div className="format-grid" role="radiogroup" aria-label="Export format">
            {FORMATS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={format === f.id}
                className={`format-card ${format === f.id ? 'format-card--active' : ''}`}
                onClick={() => {
                  setFormat(f.id);
                  setError(null);
                }}
                disabled={isExporting}
              >
                <span className="format-label">{f.label}</span>
                <span className="format-desc">{f.desc}</span>
              </button>
            ))}
          </div>

          {(format === 'png' || format === 'svg') && (
            <div className="option-row">
              <div>
                <div className="option-label">Transparent background</div>
                <div className="option-sub">Keep only coloured ASCII characters</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={transparentBg}
                className={`switch ${transparentBg ? 'switch--on' : ''}`}
                onClick={() => setTransparentBg((v) => !v)}
                disabled={isExporting}
              >
                <span className="switch-thumb" />
              </button>
            </div>
          )}

          {format === 'gif' && !grid.frames && (
            <div className="option-row">
              <div>
                <div className="option-label">Include cinematic reveal</div>
                <div className="option-sub">
                  Opens with Stage 1 reveal before looping {gifMode}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={includeRevealInGif}
                className={`switch ${includeRevealInGif ? 'switch--on' : ''}`}
                onClick={() => setIncludeRevealInGif((v) => !v)}
                disabled={isExporting}
              >
                <span className="switch-thumb" />
              </button>
            </div>
          )}

          <div className="export-summary">
            <span>
              {format === 'svg'
                ? `${grid.cols}×${grid.rows} vector glyphs`
                : format === 'gif'
                  ? grid.frames
                    ? `${grid.frames.length} animated frames`
                    : `Animated · ${gifMode}`
                  : `${exportWidth}×${exportHeight} px · quality max`}
            </span>
            <span>100% local encode</span>
          </div>

          {gifProgress && (
            <div>
              <div className="export-summary" style={{ marginBottom: 6 }}>
                <span>{gifProgress.label}</span>
                <span>{gifProgress.percent}%</span>
              </div>
              <div className="progress-track" style={{ width: '100%' }}>
                <div className="progress-fill" style={{ width: `${gifProgress.percent}%` }} />
              </div>
            </div>
          )}

          {error && (
            <div className="banner banner--error" role="alert">
              <span>{error}</span>
            </div>
          )}

          <div className="modal-footer">
            <button type="button" className="link-btn" onClick={handleCopyPlainText} disabled={isExporting}>
              Copy raw text
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleExport}
              disabled={isExporting}
            >
              {isExporting
                ? format === 'gif'
                  ? 'Encoding GIF…'
                  : 'Rendering…'
                : `Download ${format.toUpperCase()}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
