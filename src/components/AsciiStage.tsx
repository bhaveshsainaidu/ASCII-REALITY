import { useEffect, useRef, useState } from 'react';
import type { AnimationMode, AsciiGrid } from '../types/ascii';
import { AsciiWebGLRenderer } from '../renderers/asciiWebGLRenderer';
import { DEFAULT_BG_HEX, renderAsciiToCanvas } from '../renderers/asciiCanvasRenderer';
import { REVEAL_DURATION_SEC } from '../renderers/animationModel';

export type RendererBackend = 'webgl2' | 'canvas2d';

interface AsciiStageProps {
  grid: AsciiGrid;
  mode: AnimationMode;
  isPlaying: boolean;
  replayToken: number;
  backgroundColor?: string;
  /** Optional explicit CSS display size (px). Defaults to container size. */
  width?: number;
  height?: number;
  onRevealProgress?: (progress: number) => void;
  onBackendChange?: (backend: RendererBackend) => void;
  className?: string;
}

/**
 * High-fidelity live ASCII display stage.
 * Automatically uses GPU-accelerated WebGL2 instanced glyphs drawn from the
 * local monospace font atlas, with deterministic Canvas 2D fallback.
 * Never displays an underlying photographic layer.
 */
export function AsciiStage({
  grid,
  mode,
  isPlaying,
  replayToken,
  backgroundColor = DEFAULT_BG_HEX,
  width,
  height,
  onRevealProgress,
  onBackendChange,
  className = '',
}: AsciiStageProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const webglRef = useRef<AsciiWebGLRenderer | null>(null);
  const [backend, setBackend] = useState<RendererBackend>('webgl2');
  const [canvasKey, setCanvasKey] = useState(0);

  // Store live animation state in refs so RAF never triggers unnecessary React renders
  const modeRef = useRef(mode);
  const playingRef = useRef(isPlaying);
  const elapsedRef = useRef(0);
  const revealDoneRef = useRef(false);
  const lastFrameTsRef = useRef<number | null>(null);
  const lastReportedPctRef = useRef(-1);
  const gifClockRef = useRef(0);
  const gifIdxRef = useRef(0);
  const lastCpuDrawRef = useRef(0);
  const onRevealProgressRef = useRef(onRevealProgress);
  const onBackendChangeRef = useRef(onBackendChange);

  modeRef.current = mode;
  playingRef.current = isPlaying;
  onRevealProgressRef.current = onRevealProgress;
  onBackendChangeRef.current = onBackendChange;

  // Reset reveal clock whenever grid changes or Replay is requested
  useEffect(() => {
    elapsedRef.current = 0;
    revealDoneRef.current = modeRef.current === 'static';
    lastFrameTsRef.current = null;
    lastReportedPctRef.current = -1;
    gifClockRef.current = 0;
    gifIdxRef.current = 0;
    onRevealProgressRef.current?.(revealDoneRef.current ? 1 : 0);
  }, [grid, replayToken]);

  // Jumping into Static or switching mode/play triggers an immediate single repaint
  const drawImmediateRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (mode === 'static') {
      revealDoneRef.current = true;
      onRevealProgressRef.current?.(1);
    }
    drawImmediateRef.current?.();
  }, [mode, isPlaying, replayToken]);

  // Initialize WebGL2 renderer (with automatic Canvas 2D fallback on loss/failure)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (backend === 'webgl2') {
      try {
        const renderer = new AsciiWebGLRenderer(canvas, grid.fontFamily, grid.fontWeight);
        renderer.uploadGrid(grid);
        webglRef.current = renderer;
        onBackendChangeRef.current?.('webgl2');

        const handleContextLost = (e: Event) => {
          e.preventDefault();
          webglRef.current?.dispose();
          webglRef.current = null;
          setBackend('canvas2d');
          setCanvasKey((k) => k + 1);
          onBackendChangeRef.current?.('canvas2d');
        };
        canvas.addEventListener('webglcontextlost', handleContextLost);

        return () => {
          canvas.removeEventListener('webglcontextlost', handleContextLost);
          renderer.dispose();
          webglRef.current = null;
        };
      } catch {
        webglRef.current = null;
        setBackend('canvas2d');
        setCanvasKey((k) => k + 1);
        onBackendChangeRef.current?.('canvas2d');
      }
    } else {
      onBackendChangeRef.current?.('canvas2d');
    }
    return undefined;
  }, [backend, grid.fontFamily, grid.fontWeight]);

  // Re-upload grid buffer into existing WebGL2 instance when grid updates
  useEffect(() => {
    if (backend === 'webgl2' && webglRef.current) {
      webglRef.current.uploadGrid(grid);
    }
  }, [backend, grid]);

  // Main requestAnimationFrame loop
  useEffect(() => {
    let rafId = 0;
    let disposed = false;

    const getRenderSize = (): { w: number; h: number } => {
      const wrap = wrapRef.current;
      const cssW = width ?? wrap?.clientWidth ?? 800;
      const cssH = height ?? wrap?.clientHeight ?? Math.round(cssW / grid.aspectRatio);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.max(1, Math.min(3840, Math.round(cssW * dpr)));
      const targetH = Math.max(1, Math.min(3840, Math.round(cssH * dpr)));
      return { w: targetW, h: targetH };
    };

    const drawSingleFrame = (now: number, forceCpu = false) => {
      const activeMode = modeRef.current;
      const { w, h } = getRenderSize();
      const sourceFrameIdx =
        grid.frames && grid.frames.length > 1 ? gifIdxRef.current : -1;

      if (webglRef.current && backend === 'webgl2') {
        webglRef.current.render(
          w,
          h,
          activeMode,
          elapsedRef.current,
          revealDoneRef.current,
          backgroundColor,
          sourceFrameIdx
        );
      } else if (canvasRef.current) {
        // Throttle Canvas 2D animated frames slightly so main thread stays responsive
        if (!forceCpu && activeMode !== 'static' && now - lastCpuDrawRef.current < 65) {
          return;
        }
        lastCpuDrawRef.current = now;
        renderAsciiToCanvas(canvasRef.current, grid, w, {
          mode: activeMode,
          elapsedSec: elapsedRef.current,
          revealCompleted: revealDoneRef.current,
          backgroundColor,
          transparent: false,
          sourceFrameIndex: sourceFrameIdx >= 0 ? sourceFrameIdx : undefined,
        });
      }
    };

    // Draw initial frame immediately and expose instant repaint trigger
    drawSingleFrame(performance.now(), true);
    drawImmediateRef.current = () => {
      lastFrameTsRef.current = null;
      drawSingleFrame(performance.now(), true);
    };

    const tick = (now: number) => {
      if (disposed) return;

      const last = lastFrameTsRef.current ?? now;
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      lastFrameTsRef.current = now;

      const activeMode = modeRef.current;
      const animating = playingRef.current && activeMode !== 'static';

      if (animating) {
        elapsedRef.current += dt;

        // Track Stage 1 reveal completion
        if (!revealDoneRef.current) {
          const p = Math.min(1, elapsedRef.current / REVEAL_DURATION_SEC);
          const pct = Math.round(p * 100);
          if (pct !== lastReportedPctRef.current) {
            lastReportedPctRef.current = pct;
            onRevealProgressRef.current?.(p);
          }
          if (p >= 1) {
            revealDoneRef.current = true;
          }
        }

        // Advance animated GIF source frame index if applicable
        if (grid.frames && grid.frames.length > 1) {
          gifClockRef.current += dt * 1000;
          const activeFrame = grid.frames[gifIdxRef.current];
          const dur = Math.max(40, activeFrame?.durationMs ?? 100);
          if (gifClockRef.current >= dur) {
            gifClockRef.current -= dur;
            gifIdxRef.current = (gifIdxRef.current + 1) % grid.frames.length;
          }
        }

        drawSingleFrame(now, false);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    // Ensure resize immediately redraws crisp paused/static frames too
    const handleResize = () => {
      drawSingleFrame(performance.now(), true);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      disposed = true;
      drawImmediateRef.current = null;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
    };
  }, [backend, grid, backgroundColor, width, height]);

  return (
    <div
      ref={wrapRef}
      className={className}
      style={
        width && height
          ? { width: `${width}px`, height: `${height}px` }
          : { width: '100%', height: '100%' }
      }
      aria-label={`Full-colour ASCII reconstruction (${grid.cols} by ${grid.rows} characters)`}
      role="img"
    >
      <canvas
        key={canvasKey}
        ref={canvasRef}
        className="stage-canvas"
      />
    </div>
  );
}
