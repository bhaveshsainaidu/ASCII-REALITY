import { buildAsciiGrid } from './asciiCore';
import type { WorkerRequest, WorkerResponse } from '../types/ascii';

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (msg.type !== 'convert') return;

  try {
    const pixels = new Uint8ClampedArray(msg.pixels);
    const extraFrames = msg.extraFrames?.map((f) => ({
      pixels: new Uint8ClampedArray(f.pixels),
      durationMs: f.durationMs,
    }));

    const grid = buildAsciiGrid(
      pixels,
      msg.width,
      msg.height,
      msg.profile,
      msg.maxCells,
      extraFrames,
      (stage, percent) => {
        const progressMsg: WorkerResponse = {
          type: 'progress',
          jobId: msg.jobId,
          stage,
          percent,
        };
        ctx.postMessage(progressMsg);
      }
    );

    // Transfer TypedArray buffers with zero copy for maximum responsiveness
    const transferables: ArrayBuffer[] = [
      grid.glyphs.buffer as ArrayBuffer,
      grid.colors.buffer as ArrayBuffer,
      grid.luminance.buffer as ArrayBuffer,
      grid.edges.buffer as ArrayBuffer,
      grid.revealTimes.buffer as ArrayBuffer,
      grid.seeds.buffer as ArrayBuffer,
    ];
    if (grid.frames) {
      for (const frame of grid.frames) {
        transferables.push(
          frame.glyphs.buffer as ArrayBuffer,
          frame.colors.buffer as ArrayBuffer,
          frame.luminance.buffer as ArrayBuffer
        );
      }
    }

    const doneMsg: WorkerResponse = {
      type: 'done',
      jobId: msg.jobId,
      grid,
    };
    ctx.postMessage(doneMsg, transferables);
  } catch (err) {
    const errorMsg: WorkerResponse = {
      type: 'error',
      jobId: msg.jobId,
      message:
        err instanceof Error
          ? err.message
          : 'Image processing failed due to an unexpected error.',
    };
    ctx.postMessage(errorMsg);
  }
};
