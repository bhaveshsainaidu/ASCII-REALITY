import { useEffect, useRef, useState } from 'react';
import type {
  AnimationMode,
  AsciiGrid,
  LoadedImageInfo,
  ProcessingProgress,
  ZoomMode,
} from '../types/ascii';
import { AsciiStage, type RendererBackend } from './AsciiStage';
import { OriginalThumbnail } from './OriginalThumbnail';
import { PlaybackBar } from './PlaybackBar';
import { ErrorBanner } from './ErrorBanner';

interface WorkspaceViewProps {
  imageInfo: LoadedImageInfo;
  grid: AsciiGrid | null;
  isProcessing: boolean;
  progress: ProcessingProgress;
  mode: AnimationMode;
  isPlaying: boolean;
  replayToken: number;
  revealProgress: number;
  error: string | null;
  onDismissError: () => void;
  onTogglePlay: () => void;
  onReplay: () => void;
  onSelectMode: (mode: AnimationMode) => void;
  onRevealProgress: (p: number) => void;
}

export function WorkspaceView({
  imageInfo,
  grid,
  isProcessing,
  progress,
  mode,
  isPlaying,
  replayToken,
  revealProgress,
  error,
  onDismissError,
  onTogglePlay,
  onReplay,
  onSelectMode,
  onRevealProgress,
}: WorkspaceViewProps) {
  const shellRef = useRef<HTMLDivElement | null>(null);
  const [stageDims, setStageDims] = useState<{ w: number; h: number }>({ w: 800, h: 520 });
  const [zoom, setZoom] = useState<ZoomMode>('fit');
  const [backend, setBackend] = useState<RendererBackend>('webgl2');

  const aspect = grid?.aspectRatio ?? imageInfo.width / Math.max(1, imageInfo.height);

  // Measure available workspace area and compute exact aspect-ratio-preserving dimensions
  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;

    const compute = () => {
      const padX = window.innerWidth < 600 ? 28 : 56;
      const padY = window.innerWidth < 600 ? 28 : 40;
      const availW = Math.max(160, shell.clientWidth - padX);
      const availH = Math.max(160, shell.clientHeight - padY);

      if (zoom === 'fit' || !grid) {
        let w = availW;
        let h = w / aspect;
        if (h > availH) {
          h = availH;
          w = h * aspect;
        }
        setStageDims({ w: Math.round(w), h: Math.round(h) });
      } else {
        const cellPx = zoom === 'actual' ? 8 : 13;
        const w = Math.round(grid.cols * cellPx);
        const h = Math.round(w / aspect);
        setStageDims({ w, h });
      }
    };

    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(shell);
    return () => ro.disconnect();
  }, [aspect, zoom, grid]);

  return (
    <main className="workspace">
      {imageInfo.animationNote && (
        <div className="inline-note">{imageInfo.animationNote}</div>
      )}

      {error && (
        <ErrorBanner
          message={error}
          onDismiss={onDismissError}
          className="banner--workspace"
        />
      )}

      <div
        ref={shellRef}
        className={`workspace-stage-shell ${zoom !== 'fit' ? 'workspace-stage-shell--zoomed' : ''}`}
      >
        <div
          className="stage-artwork"
          style={{ width: stageDims.w, height: stageDims.h }}
        >
          {grid && (
            <AsciiStage
              grid={grid}
              mode={mode}
              isPlaying={isPlaying}
              replayToken={replayToken}
              width={stageDims.w}
              height={stageDims.h}
              onRevealProgress={onRevealProgress}
              onBackendChange={setBackend}
            />
          )}

          {isProcessing && (
            <div className="processing-overlay" role="status" aria-live="polite">
              <h2 className="processing-title">Reconstructing in characters…</h2>
              <p className="processing-stage">
                {progress.stage || 'Preparing image…'} · {progress.percent}%
              </p>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${progress.percent}%` }} />
              </div>
            </div>
          )}
        </div>
      </div>

      <OriginalThumbnail imageInfo={imageInfo} />

      {grid && (
        <div className="stage-hud" aria-label="Zoom and renderer controls">
          <button
            type="button"
            className={`hud-chip ${zoom === 'fit' ? 'hud-chip--active' : ''}`}
            onClick={() => setZoom('fit')}
            aria-pressed={zoom === 'fit'}
          >
            Fit
          </button>
          <button
            type="button"
            className={`hud-chip ${zoom === 'actual' ? 'hud-chip--active' : ''}`}
            onClick={() => setZoom('actual')}
            aria-pressed={zoom === 'actual'}
            title="Inspect individual characters"
          >
            100%
          </button>
          <button
            type="button"
            className={`hud-chip ${zoom === 'detail' ? 'hud-chip--active' : ''}`}
            onClick={() => setZoom('detail')}
            aria-pressed={zoom === 'detail'}
            title="Close-up macro glyph view"
          >
            200%
          </button>
          <span className="hud-sep" aria-hidden="true" />
          <span className="hud-badge" title={`Rendered using ${backend === 'webgl2' ? 'GPU WebGL2 instanced glyphs' : 'CPU Canvas 2D glyphs'}`}>
            {backend === 'webgl2' ? 'GPU' : 'CPU'}
          </span>
        </div>
      )}

      <PlaybackBar
        mode={mode}
        isPlaying={isPlaying}
        revealProgress={revealProgress}
        processingMs={grid?.processingMs}
        onTogglePlay={onTogglePlay}
        onReplay={onReplay}
        onSelectMode={onSelectMode}
      />
    </main>
  );
}
