export type AnimationMode = 'living' | 'drift' | 'shimmer' | 'wave' | 'glitch' | 'static';

export type ExportFormat = 'png' | 'jpeg' | 'svg' | 'gif';

export type ZoomMode = 'fit' | 'actual' | 'detail';

export interface GlyphProfile {
  /** Strictly printable ASCII characters (0x20..0x7E) */
  chars: string[];
  /** Normalized total ink coverage [0..1] for each glyph */
  coverage: Float32Array;
  /** 3x2 sub-cell ink density vectors (length = chars.length * 6), scaled to [0..1] */
  vectors: Float32Array;
  /** Normalized horizontal gradient affinity [-1..1] */
  edgeX: Float32Array;
  /** Normalized vertical gradient affinity [-1..1] */
  edgeY: Float32Array;
  /** Diagonal slash affinity (/ = +1, \ = -1) */
  diag: Float32Array;
  /** Indices sorted strictly by coverage ascending */
  densityOrder: Uint8Array;
  /** Reverse lookup: glyph index -> rank in densityOrder */
  rankOfGlyph: Uint8Array;
  /** Exact cell aspect ratio (cellHeight / cellWidth) from real font metrics */
  charAspect: number;
  /** Font family string used for measurement and rendering */
  fontFamily: string;
  /** Font weight used for ASCII glyphs */
  fontWeight: number;
}

export interface AsciiGrid {
  cols: number;
  rows: number;
  /** Original decoded source dimensions */
  sourceWidth: number;
  sourceHeight: number;
  /** Exact rendered aspect ratio (sourceWidth / sourceHeight) */
  aspectRatio: number;
  /** Exact char aspect ratio used when generating the grid */
  charAspect: number;
  /** Glyph index into chars array (length = cols * rows) */
  glyphs: Uint8Array;
  /** sRGB red, green, blue, alpha bytes per cell (length = cols * rows * 4) */
  colors: Uint8Array;
  /** Per-cell normalized perceptual luminance [0..1] (length = cols * rows) */
  luminance: Float32Array;
  /** Per-cell normalized Sobel edge magnitude [0..1] (length = cols * rows) */
  edges: Float32Array;
  /** Deterministic per-cell reveal time [0..1] */
  revealTimes: Float32Array;
  /** Deterministic per-cell pseudo-random seed [0..1] */
  seeds: Float32Array;
  /** Printable ASCII character lookup table */
  chars: string[];
  /** Density-sorted glyph indices for smooth transitions */
  densityOrder: Uint8Array;
  /** Reverse lookup glyphIndex -> density rank */
  rankOfGlyph: Uint8Array;
  /** Font metadata for pixel-exact rendering and SVG export */
  fontFamily: string;
  fontWeight: number;
  /** Processing stats */
  processingMs: number;
  /** Optional multi-frame data for animated GIF inputs */
  frames?: AsciiFrame[];
}

export interface AsciiFrame {
  glyphs: Uint8Array;
  colors: Uint8Array;
  luminance: Float32Array;
  durationMs: number;
}

export interface LoadedImageInfo {
  name: string;
  mimeType: string;
  fileSizeBytes: number;
  width: number;
  height: number;
  objectUrl: string;
  isAnimated: boolean;
  frameCount: number;
  animationNote?: string;
}

export interface ProcessingProgress {
  stage: string;
  percent: number;
}

export interface WorkerRequest {
  type: 'convert';
  jobId: number;
  width: number;
  height: number;
  /** RGBA pixel buffer (transferred) */
  pixels: ArrayBuffer;
  /** Optional extra frames for animated GIF input */
  extraFrames?: Array<{ pixels: ArrayBuffer; durationMs: number }>;
  profile: {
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
  };
  maxCells: number;
}

export type WorkerResponse =
  | { type: 'progress'; jobId: number; stage: string; percent: number }
  | { type: 'done'; jobId: number; grid: AsciiGrid }
  | { type: 'error'; jobId: number; message: string };

export interface ExportOptions {
  format: ExportFormat;
  transparentBg: boolean;
  animationMode: AnimationMode;
  includeRevealInGif: boolean;
  /** Background colour used for non-transparent exports */
  backgroundColor: string;
}
