import type { LoadedImageInfo } from '../types/ascii';

const SUPPORTED_EXTENSIONS = new Set([
  'jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif', 'avif', 'jfif', 'tif', 'tiff', 'svg', 'ico',
]);

const MAX_FILE_SIZE_BYTES = 64 * 1024 * 1024; // 64 MB safety limit
const MAX_DECODE_EDGE = 4096; // Native 4K support
const MAX_ANALYSIS_EDGE = 2400; // Area-averaging >2400px yields no extra accuracy for ~300-col grids
const MAX_GIF_FRAMES = 32;
const MAX_GIF_EDGE = 960;

export interface DecodedImageResult {
  info: LoadedImageInfo;
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
  extraFrames?: Array<{ pixels: Uint8ClampedArray; durationMs: number }>;
}

function getExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
}

export function validateImageFile(file: File): string | null {
  if (!file || file.size === 0) {
    return 'The selected file is empty.';
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return `File is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Maximum supported size is 64 MB.`;
  }
  const ext = getExtension(file.name);
  const mime = (file.type || '').toLowerCase();
  const isImageMime = mime.startsWith('image/');
  const isKnownExt = SUPPORTED_EXTENSIONS.has(ext);

  if (!isImageMime && !isKnownExt) {
    return `Unsupported file format (${ext || mime || 'unknown'}). Please choose a JPG, PNG, WebP, BMP, GIF, or AVIF image.`;
  }
  return null;
}

function computeBoundedSize(
  w: number,
  h: number,
  maxEdge: number
): { width: number; height: number } {
  const longest = Math.max(w, h);
  if (longest <= maxEdge) return { width: w, height: h };
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  };
}

/**
 * Attempts to decode animated GIF frames natively using the WebCodecs
 * ImageDecoder API (100% offline, zero external libraries). Falls back cleanly
 * if the browser lacks ImageDecoder support.
 */
async function tryDecodeAnimatedGif(
  file: File
): Promise<{
  frames: Array<{ pixels: Uint8ClampedArray; durationMs: number }>;
  totalFrameCount: number;
  width: number;
  height: number;
} | null> {
  if (typeof globalThis === 'undefined' || !('ImageDecoder' in globalThis)) {
    return null;
  }

  type DecoderInstance = {
    completed: Promise<void>;
    tracks: {
      ready: Promise<void>;
      selectedTrack?: { frameCount: number; repetitionCount: number } | null;
    };
    decode: (opts: { frameIndex: number }) => Promise<{
      image: VideoFrame;
    }>;
    close: () => void;
  };

  type DecoderCtor = new (init: { data: BufferSource; type: string }) => DecoderInstance;
  const Decoder = (globalThis as unknown as { ImageDecoder: DecoderCtor }).ImageDecoder;

  let decoder: DecoderInstance | null = null;
  try {
    const buffer = await file.arrayBuffer();
    decoder = new Decoder({ data: buffer, type: 'image/gif' });
    await decoder.tracks.ready;
    const track = decoder.tracks.selectedTrack;
    const totalFrameCount = track?.frameCount ?? 1;
    if (totalFrameCount <= 1) {
      decoder.close();
      return null;
    }

    const stride = Math.max(1, Math.ceil(totalFrameCount / MAX_GIF_FRAMES));
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      decoder.close();
      return null;
    }

    const frames: Array<{ pixels: Uint8ClampedArray; durationMs: number }> = [];
    let outW = 0;
    let outH = 0;

    for (let idx = 0; idx < totalFrameCount && frames.length < MAX_GIF_FRAMES; idx += stride) {
      const result = await decoder.decode({ frameIndex: idx });
      const vf = result.image;
      try {
        if (outW === 0) {
          const bounded = computeBoundedSize(vf.displayWidth, vf.displayHeight, MAX_GIF_EDGE);
          outW = bounded.width;
          outH = bounded.height;
          canvas.width = outW;
          canvas.height = outH;
        }
        ctx.clearRect(0, 0, outW, outH);
        ctx.drawImage(vf, 0, 0, outW, outH);
        const imgData = ctx.getImageData(0, 0, outW, outH);
        // VideoFrame.duration is in microseconds
        const rawDurationMs = vf.duration ? vf.duration / 1000 : 100;
        frames.push({
          pixels: new Uint8ClampedArray(imgData.data),
          durationMs: Math.max(40, Math.round(rawDurationMs * stride)),
        });
      } finally {
        vf.close();
      }
    }

    decoder.close();
    if (frames.length <= 1) return null;
    return { frames, totalFrameCount, width: outW, height: outH };
  } catch {
    if (decoder) {
      try {
        decoder.close();
      } catch {
        // Ignore cleanup errors
      }
    }
    return null;
  }
}

function drawSourceToPixels(
  source: CanvasImageSource,
  srcW: number,
  srcH: number
): { width: number; height: number; pixels: Uint8ClampedArray } {
  const safeW = Math.min(srcW, MAX_DECODE_EDGE);
  const safeH = Math.min(srcH, MAX_DECODE_EDGE);
  const bounded = computeBoundedSize(
    srcW,
    srcH,
    Math.max(safeW, safeH) > MAX_ANALYSIS_EDGE ? MAX_ANALYSIS_EDGE : MAX_DECODE_EDGE
  );

  const canvas = document.createElement('canvas');
  canvas.width = bounded.width;
  canvas.height = bounded.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Unable to allocate local canvas buffer for image decoding.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, bounded.width, bounded.height);
  ctx.drawImage(source, 0, 0, bounded.width, bounded.height);

  try {
    const imgData = ctx.getImageData(0, 0, bounded.width, bounded.height);
    return {
      width: bounded.width,
      height: bounded.height,
      pixels: new Uint8ClampedArray(imgData.data),
    };
  } catch {
    throw new Error('Out of memory while reading image pixels. Please try a smaller image.');
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

function loadViaHtmlImage(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('Could not decode this image file. It may be corrupted or use an unsupported codec in your browser.'));
    img.src = objectUrl;
  });
}

/**
 * Loads, validates, EXIF-orients, and decodes an uploaded image completely
 * offline inside browser memory.
 */
export async function loadImageFile(file: File): Promise<DecodedImageResult> {
  const validationError = validateImageFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const objectUrl = URL.createObjectURL(file);
  const mimeType = (file.type || `image/${getExtension(file.name) || 'png'}`).toLowerCase();

  try {
    // Attempt multi-frame animated GIF decoding first when applicable
    if (mimeType === 'image/gif' || getExtension(file.name) === 'gif') {
      const animated = await tryDecodeAnimatedGif(file);
      if (animated && animated.frames.length > 1) {
        const firstFrame = animated.frames[0];
        if (firstFrame) {
          // Probe true natural dimensions from image element quickly
          const img = await loadViaHtmlImage(objectUrl).catch(() => null);
          const naturalW = img?.naturalWidth || animated.width;
          const naturalH = img?.naturalHeight || animated.height;
          return {
            info: {
              name: file.name,
              mimeType,
              fileSizeBytes: file.size,
              width: naturalW,
              height: naturalH,
              objectUrl,
              isAnimated: true,
              frameCount: animated.totalFrameCount,
              animationNote: `Animated GIF preserved (${animated.frames.length} sampled frames from ${animated.totalFrameCount}).`,
            },
            width: animated.width,
            height: animated.height,
            pixels: firstFrame.pixels,
            extraFrames: animated.frames,
          };
        }
      }
    }

    // Standard single-frame decode honoring EXIF orientation metadata
    let decodedW = 0;
    let decodedH = 0;
    let extracted: { width: number; height: number; pixels: Uint8ClampedArray };

    if (typeof createImageBitmap === 'function') {
      let bitmap: ImageBitmap | null = null;
      try {
        bitmap = await createImageBitmap(file, {
          imageOrientation: 'from-image',
          premultiplyAlpha: 'none',
        });
        decodedW = bitmap.width;
        decodedH = bitmap.height;
        extracted = drawSourceToPixels(bitmap, decodedW, decodedH);
      } catch {
        // Fallback to HTMLImageElement for SVG or older EXIF edge cases
        const img = await loadViaHtmlImage(objectUrl);
        decodedW = img.naturalWidth;
        decodedH = img.naturalHeight;
        if (decodedW === 0 || decodedH === 0) {
          throw new Error('The image has zero width or height.');
        }
        extracted = drawSourceToPixels(img, decodedW, decodedH);
      } finally {
        if (bitmap) bitmap.close();
      }
    } else {
      const img = await loadViaHtmlImage(objectUrl);
      decodedW = img.naturalWidth;
      decodedH = img.naturalHeight;
      if (decodedW === 0 || decodedH === 0) {
        throw new Error('The image has zero width or height.');
      }
      extracted = drawSourceToPixels(img, decodedW, decodedH);
    }

    const isGifFallback = mimeType === 'image/gif' || getExtension(file.name) === 'gif';
    return {
      info: {
        name: file.name,
        mimeType,
        fileSizeBytes: file.size,
        width: decodedW,
        height: decodedH,
        objectUrl,
        isAnimated: false,
        frameCount: 1,
        animationNote: isGifFallback
          ? 'Using representative first frame of GIF (multi-frame decoding unavailable or single-frame GIF).'
          : undefined,
      },
      width: extracted.width,
      height: extracted.height,
      pixels: extracted.pixels,
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err instanceof Error
      ? err
      : new Error('An unexpected error occurred while decoding the image.');
  }
}
