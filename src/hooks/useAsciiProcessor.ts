import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AsciiGrid,
  GlyphProfile,
  ProcessingProgress,
  WorkerRequest,
  WorkerResponse,
} from '../types/ascii';
import { getGlyphProfile } from '../engine/charRamp';
import { buildAsciiGrid } from '../engine/asciiCore';

export function getDeviceCellBudget(): number {
  if (typeof window === 'undefined') return 26000;
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory || 4;
  const isSmall = Math.min(window.innerWidth, window.innerHeight) < 640;

  if (isSmall || mem <= 2 || cores <= 2) {
    return 15000;
  }
  if (cores >= 8 && mem >= 8) {
    return 32000;
  }
  return 26000;
}

export interface ProcessPixelsInput {
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
  extraFrames?: Array<{ pixels: Uint8ClampedArray; durationMs: number }>;
  maxCells?: number;
}

/**
 * Manages a dedicated Web Worker for non-blocking ASCII reconstruction with
 * graceful synchronous fallback if Workers are unavailable in the environment.
 */
export function useAsciiProcessor() {
  const workerRef = useRef<Worker | null>(null);
  const jobIdRef = useRef(0);
  const pendingRef = useRef<{
    resolve: (grid: AsciiGrid) => void;
    reject: (err: Error) => void;
  } | null>(null);
  const profileRef = useRef<GlyphProfile | null>(null);

  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<ProcessingProgress>({ stage: '', percent: 0 });

  const disposeWorker = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    if (pendingRef.current) {
      pendingRef.current.reject(new DOMException('Conversion cancelled.', 'AbortError'));
      pendingRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      disposeWorker();
    };
  }, [disposeWorker]);

  const ensureWorker = useCallback((): Worker | null => {
    if (workerRef.current) return workerRef.current;
    try {
      const worker = new Worker(new URL('../engine/asciiWorker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const msg = event.data;
        if (msg.jobId !== jobIdRef.current) return;

        if (msg.type === 'progress') {
          setProgress({ stage: msg.stage, percent: msg.percent });
        } else if (msg.type === 'done') {
          setIsProcessing(false);
          setProgress({ stage: 'Ready', percent: 100 });
          const pending = pendingRef.current;
          pendingRef.current = null;
          pending?.resolve(msg.grid);
        } else if (msg.type === 'error') {
          setIsProcessing(false);
          const pending = pendingRef.current;
          pendingRef.current = null;
          pending?.reject(new Error(msg.message));
        }
      };
      worker.onerror = () => {
        setIsProcessing(false);
        const pending = pendingRef.current;
        pendingRef.current = null;
        pending?.reject(new Error('Background processing worker encountered an error.'));
        worker.terminate();
        workerRef.current = null;
      };
      workerRef.current = worker;
      return worker;
    } catch {
      return null;
    }
  }, []);

  const processPixels = useCallback(
    async (input: ProcessPixelsInput): Promise<AsciiGrid> => {
      // Cancel any superseded job cleanly
      jobIdRef.current += 1;
      const jobId = jobIdRef.current;
      if (pendingRef.current) {
        pendingRef.current.reject(new DOMException('Superseded by new conversion.', 'AbortError'));
        pendingRef.current = null;
      }

      setIsProcessing(true);
      setProgress({ stage: 'Calibrating font metrics…', percent: 4 });

      const profile = profileRef.current ?? (await getGlyphProfile());
      profileRef.current = profile;

      const maxCells = input.maxCells ?? getDeviceCellBudget();
      const worker = ensureWorker();

      if (worker) {
        return new Promise<AsciiGrid>((resolve, reject) => {
          pendingRef.current = { resolve, reject };

          // Clone buffers for safe transfer without mutating caller's cached copy
          const pixelCopy = new Uint8ClampedArray(input.pixels);
          const extraCopy = input.extraFrames?.map((f) => ({
            pixels: new Uint8ClampedArray(f.pixels).buffer as ArrayBuffer,
            durationMs: f.durationMs,
          }));

          const transfer: ArrayBuffer[] = [pixelCopy.buffer as ArrayBuffer];
          if (extraCopy) {
            for (const ef of extraCopy) transfer.push(ef.pixels);
          }

          const payload: WorkerRequest = {
            type: 'convert',
            jobId,
            width: input.width,
            height: input.height,
            pixels: pixelCopy.buffer as ArrayBuffer,
            extraFrames: extraCopy,
            profile: {
              chars: profile.chars,
              coverage: profile.coverage,
              vectors: profile.vectors,
              edgeX: profile.edgeX,
              edgeY: profile.edgeY,
              diag: profile.diag,
              densityOrder: profile.densityOrder,
              rankOfGlyph: profile.rankOfGlyph,
              charAspect: profile.charAspect,
              fontFamily: profile.fontFamily,
              fontWeight: profile.fontWeight,
            },
            maxCells,
          };

          worker.postMessage(payload, transfer);
        });
      }

      // Main-thread fallback if Web Worker API is unavailable
      try {
        const grid = buildAsciiGrid(
          input.pixels,
          input.width,
          input.height,
          profile,
          maxCells,
          input.extraFrames,
          (stage, percent) => setProgress({ stage, percent })
        );
        setIsProcessing(false);
        return grid;
      } catch (err) {
        setIsProcessing(false);
        throw err instanceof Error ? err : new Error('ASCII conversion failed.');
      }
    },
    [ensureWorker]
  );

  return { processPixels, isProcessing, progress, cancel: disposeWorker };
}
