# ASCII REALITY

> **Reality, written in characters.**
> Transform photographs into living, full-colour ASCII art — deterministically, offline, and entirely on your device.

**ASCII REALITY** is a privacy-first, offline-capable web studio that reconstructs uploaded photographs using tens of thousands of actual coloured ASCII characters. There is **no generative AI**, **no cloud processing**, **no hidden photographic underlay**, and **no external network dependency**.

---

## Core Principles

| Principle | How ASCII REALITY Enforces It |
| :--- | :--- |
| **Absolute Image Fidelity** | Original composition, aspect ratio, EXIF orientation, skin tones, highlights, shadows, and natural colour gradients are preserved verbatim from the source image. |
| **Zero Generative AI** | Pure deterministic image processing in TypeScript. No diffusion models, no face reconstruction, no beautification, no synthetic detail. |
| **No Hidden Photo Layer** | Every rendered pixel in the preview, PNG, JPEG, SVG, and GIF outputs comes strictly from real ASCII font glyphs drawn over a uniform solid (or transparent) background. |
| **Full Colour by Default** | Every glyph receives colour sampled directly from its source image region in linear RGB space, with zero automatic grading or saturation boosts. |
| **Privacy & Offline First** | All decoding, conversion, animation, and export run locally inside browser memory and Web Workers. Enforced by a strict same-origin Content Security Policy and precaching Service Worker. |

**Workflow:** `Upload → Generate → Preview → Export`

---

## Live Architecture & Flow Maps

### 1. End-to-End Application Flow

```mermaid
flowchart TD
    A["User opens ASCII REALITY"] --> B{"Offline cache ready?"}
    B -- "First visit" --> C["Service Worker precaches local assets and fonts"]
    B -- "Subsequent / Offline" --> D["Load instantly from local Cache Storage"]
    C --> E["Landing View (Live procedural optical study)"]
    D --> E

    E --> F["Upload / Drag-and-Drop / Paste / Try Optical Study"]
    F --> G["Validate format, size (<= 64 MB), EXIF orientation"]
    G -- "Invalid file" --> H["Show actionable inline error alert"]
    G -- "Valid image / GIF" --> I["Decode pixels locally (createImageBitmap / ImageDecoder)"]

    I --> J["Send transferred RGBA buffer to Web Worker"]
    J --> K["Compute adaptive grid & run deterministic ASCII reconstruction"]
    K --> L["Transfer AsciiGrid typed arrays back (zero-copy)"]

    L --> M["Workspace Stage"]
    M --> N["Stage 1: Cinematic ASCII Reveal (2.55 s)"]
    N --> O["Stage 2: Subtle Living Typography (or Static exact view)"]
    O --> P{"User Action"}
    P -- "Play / Pause / Replay / Static" --> O
    P -- "Zoom (Fit / 100% / 200%)" --> O
    P -- "Original Thumbnail (+ / - / Hide)" --> O
    P -- "Export" --> Q["Local Export Modal (PNG / JPEG / SVG / GIF / Raw Text)"]
    Q --> R["Browser file download (zero server round-trip)"]
```

### 2. Deterministic Image-to-ASCII Conversion Pipeline

```mermaid
flowchart LR
    subgraph FontCal ["1. Font Profiling (charRamp.ts)"]
        F1["Bundled JetBrains Mono (700)"] --> F2["Rasterize 70 organic ASCII glyphs"]
        F2 --> F3["Measure advance width, line height (0.96), exact charAspect"]
        F3 --> F4["Build coverage, 3x2 ink vectors & directional edge affinities"]
    end

    subgraph Resample ["2. Linear-RGB Resampling (asciiCore.ts)"]
        S1["Source RGBA Buffer"] --> S2["Compute aspect-preserving (cols, rows) <= device budget"]
        S2 --> S3["sRGB -> Linear RGB LUT area averaging"]
        S3 --> S4["Whole-cell RGB + alpha & 3x2 sub-cell RGB/luminance"]
    end

    subgraph Analyze ["3. Multi-Scale Analysis"]
        S4 --> A1["BT.709 perceptual luminance"]
        S4 --> A2["3x3 Sobel edge magnitude & orientation"]
        S4 --> A3["Internal sub-cell contrast & diagonal cues"]
    end

    subgraph Match ["4. Glyph & Colour Assignment"]
        F4 --> M1["Cost match: coverage + 3x2 shape + edge/diag alignment"]
        A1 --> M1
        A2 --> M1
        A3 --> M1
        M1 --> M2["4x4 Bayer micro-dither (density target only)"]
        M2 --> M3["Flat areas: exact area-avg RGB; sharp edges: ink-weighted blend"]
        M3 --> M4["AsciiGrid (glyphs, RGBA colors, luminance, edges, revealTimes, seeds)"]
    end
```

### 3. Rendering, Animation & Export Architecture

```mermaid
flowchart TD
    G["AsciiGrid (Typed Arrays)"] --> R{"Live Preview Backend"}
    R -- "WebGL2 available" --> WGL["AsciiWebGLRenderer: GPU instanced quads + font atlas + GLSL shader"]
    R -- "Unavailable / context lost" --> C2D["Canvas 2D fallback: direct fillText loop (throttled CPU redraw)"]

    WGL --> AN["Two-Stage Animation Model"]
    C2D --> AN
    AN --> S1["Stage 1: Center-and-structure reveal (2.55 s, converges to exact grid)"]
    AN --> S2["Stage 2: Living / Drift / Shimmer / Wave / Glitch / Static"]

    G --> EX{"Local Export Engine"}
    EX -- "PNG" --> EP["Canvas 2D fillText (up to 3840 px, optional transparent bg)"]
    EX -- "JPEG" --> EJ["Canvas 2D fillText (quality 0.92, obsidian bg)"]
    EX -- "SVG" --> ES["Pure vector <text> + colour-run coalesced <tspan> (no raster layer)"]
    EX -- "GIF" --> EG["Pre-rasterized 8-bit glyph masks + shared rgb565 palette (gifenc)"]
    EX -- "Raw Text" --> ET["Plain printable ASCII rows copied to clipboard"]
```

### 4. Privacy & Offline Execution Sequence

```mermaid
sequenceDiagram
    participant U as User Device / Browser
    participant SW as Service Worker (sw.js)
    participant UI as React Main Thread
    participant WK as Web Worker (asciiWorker.ts)
    participant GPU as WebGL2 / Canvas 2D

    U->>SW: Load app (initial visit)
    SW-->>U: Precache HTML, JS, worker, manifest & local WOFF2 fonts
    Note over U,SW: Subsequent loads & image work succeed with zero internet access
    U->>UI: Select local photo (File / Drop / Paste)
    UI->>UI: Decode via createImageBitmap / ImageDecoder (memory only)
    UI->>WK: postMessage(RGBA ArrayBuffer, transferred)
    WK-->>UI: progress updates (%)
    WK-->>UI: AsciiGrid TypedArrays (transferred, zero-copy)
    UI->>GPU: Render actual coloured ASCII glyphs
    U->>UI: Export PNG / JPEG / SVG / GIF
    UI-->>U: Generate Blob locally and trigger download
    Note over U,GPU: Zero external requests — CSP blocks all non-'self' origins
```

---

## How It Works (Technical Deep Dive)

### 1. Real Font Calibration (`src/engine/charRamp.ts`)
Instead of guessing character brightness with a hard-coded lookup table, ASCII REALITY measures the **actual rendered glyphs** of the locally bundled **JetBrains Mono (`700` bold)** font on an offscreen canvas at `64 px`:
- **Organic Character Set (70 printable ASCII chars):**
  `` ` $@B%8&WM#*oahkbdpqwmZO0QLCJUYXzcvunxrjft/\|()1{}[]?-_+~<>i!lI;:,"^`'.` ``
  Deliberately omits visually noisy asymmetric digits (`2, 3, 4, 5, 6, 7, 9`) so smooth gradients (skin, skies, shadows) render cleanly without repeating numerals.
- **Font Metrics:** Measures `advanceWidth` (`M`) and tight `0.96 × fontSize` line height to compute the exact `charAspect = cellH / cellW`, preventing stretching and increasing natural ink coverage without altering any RGB value.
- **Shape & Edge Descriptors:** For every glyph, computes normalized total ink coverage, a `3×2` sub-cell ink density vector (`6` values), horizontal/vertical gradient affinity, and diagonal affinity (`/` vs `\`).

### 2. Adaptive Aspect-Preserving Grid (`src/engine/asciiCore.ts`)
To maintain consistent photographic detail across landscape, square, and portrait images while respecting device resources, grid resolution is derived from a device cell budget (`maxCells`: `15,000` on mobile/low-memory, `26,000` standard, `32,000` on 8+ core / 8+ GB systems):

```text
cols = clamp(round(sqrt(maxCells * (srcW / srcH) * charAspect)), 8, srcW)
rows = max(1, round(cols / (srcW / srcH) / charAspect))
```

Small source images are never upscaled beyond their native pixel column count (`cols <= srcW`).

### 3. Gamma-Aware Sampling & Shape Matching
1. **Linear-RGB Area Resampling:** A 256-entry `sRGB → linear` LUT integrates all source pixels falling inside each cell and each of its `3×2` sub-bins — eliminating nearest-neighbour aliasing and preserving subtle gradients. Transparent pixels (`alpha < 0.04`) remain blank spaces so PNG cutouts stay clean.
2. **Multi-Scale Edge & Contrast Analysis:** Computes BT.709 perceptual luminance and `3×3` Sobel edge magnitude/orientation across the cell grid, plus internal sub-cell contrast.
3. **Optimal Glyph Selection:** Minimizes a weighted cost combining:
   - Total coverage error (`w = 2.1`) anchored to `baseLum^0.92 * 0.96 + 0.02` plus a subtle `4×4` Bayer micro-dither (`±0.021`, density target only — **never modifies RGB**).
   - `3×2` sub-cell shape vector L2 error (`w = 0.36`) with local shape boost so eyes, pupils, lips, hair strands, and edges sculpt cleanly.
   - Sobel edge orientation and diagonal alignment (`/` vs `\`) along strong structural contours.
4. **Faithful Colour Sampling:** Smooth areas use the exact linear-average sRGB colour. Along crisp internal edges (e.g., bright eye catchlights beside dark eyelashes), RGB blends gently (up to `50%`) with glyph-ink-weighted sub-cell RGB so fine coloured highlights remain sharp without haloing.

### 4. Image Decoding & Format Handling (`src/engine/imageLoader.ts`)
- Validates file MIME/extension and enforces a `64 MB` safety limit.
- Respects EXIF orientation via `createImageBitmap(file, { imageOrientation: 'from-image', premultiplyAlpha: 'none' })`, falling back to `<img>` decoding where needed.
- Supports images up to **4K (`4096 px` decode edge)**, proportionally bounding analysis buffers (`2400 px` max edge) to avoid unnecessary memory copies.
- **Animated GIF Support:** Uses the native WebCodecs `ImageDecoder` API (zero external libraries) to extract up to `32` representative frames with timing preserved. Falls back to the first frame with an inline notice when `ImageDecoder` is unavailable or the GIF is single-frame.

### 5. Hybrid Rendering Engine (`src/renderers/`)
- **GPU Path (`AsciiWebGLRenderer`):** Uploads a high-res rasterized glyph atlas built from the local monospace font and renders all cells in a single `drawArraysInstanced` call. A fragment alpha gamma (`pow(rawA, 0.78)`) counteracts mipmap stroke thinning so the live WebGL2 preview matches Canvas 2D sharpness.
- **CPU Fallback (`renderAsciiToCanvas`):** Automatically activates if WebGL2 is unavailable or context is lost, rendering real `fillText` glyphs with throttled animation updates.

### 6. Identity-Safe Two-Stage Animation (`src/renderers/animationModel.ts`)
- **Stage 1 — Cinematic Reveal (`2.55 s`):** Starts empty and sweeps outward along structure, edges, and luminance, briefly resolving through `. : - = + * #` before converging **mathematically identically** onto the static ASCII grid.
- **Stage 2 — Subtle Living Typography:**
  - `Living` — gentle luminance shimmer, soft ambient highlight sweep, micro drift, and rare single-step midtone glyph pulses.
  - `Drift` — ultra-subtle sub-cell displacement keeping composition locked.
  - `Shimmer` — restrained travelling highlight sheen and micro twinkle.
  - `Wave` — smooth diagonal wave shifting low-edge midtones by `±1` density rank.
  - `Glitch` — very restrained periodic scanline jitter every `4.6 s`.
  - `Static` — exact deterministic output with zero offset or flicker.
- Respects `prefers-reduced-motion: reduce` automatically on load.

### 7. Local Multi-Format Export (`src/components/ExportModal.tsx`, `src/engine/gifEncoder.ts`, `src/renderers/svgExporter.ts`)
- **PNG:** Lossless Canvas 2D `fillText` export up to `3840 px` long edge, with optional **transparent background**.
- **JPEG:** High-quality colour export (`0.92`) on solid obsidian `#08080a`.
- **SVG:** True scalable vector text using `<text>` rows and colour-run coalesced `<tspan fill="#rrggbb">` elements with exact column spacing (`textLength` / `lengthAdjust="spacing"`). Contains **zero `<image>` raster layers**.
- **GIF:** Local animated GIF89a built with `gifenc`. Pre-rasterizes each glyph once into compact 8-bit alpha masks for fast buffer blitting and quantizes one shared global `rgb565` 256-colour palette for flicker-free colour reproduction. Supports reveal toggle, progress bar, and cancellation.
- **Raw Text:** Copies plain printable ASCII lines directly to the clipboard.

### 8. Privacy, CSP & Offline Service Worker
- All fonts (`Instrument Serif`, `Inter`, `JetBrains Mono`) are bundled locally via `@fontsource` (`~1.38 MB` total `dist/`).
- `index.html` enforces a strict Content Security Policy:
  ```text
  default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
  img-src 'self' blob: data:; font-src 'self' data:; worker-src 'self' blob:;
  connect-src 'self' blob: data:; object-src 'none'; base-uri 'self';
  ```
- A custom Vite plugin in `vite.config.ts` emits `dist/sw.js` with a content-hashed cache name and the exact list of emitted assets so the app works reliably offline after its first load.

---

## Supported Input Formats

| Format | Support | Notes |
| :--- | :--- | :--- |
| **JPG / JPEG / JFIF** | Full | Honors EXIF orientation |
| **PNG** | Full | Preserves transparency for transparent PNG/SVG export |
| **WebP** | Full | Static decoding via browser native engine |
| **GIF** | Full | Multi-frame animation preserved via `ImageDecoder` (up to 32 frames); single-frame fallback otherwise |
| **BMP / ICO** | Full | Browser native decode |
| **AVIF** | Browser-native | Supported where the browser includes an AVIF decoder |

---

## Project Structure

```text
.
├── .github/workflows/
│   └── deploy.yml                # GitHub Pages CI/CD build & deploy workflow
├── public/
│   ├── icon.svg                  # App / PWA icon
│   └── manifest.webmanifest      # Web app manifest for standalone/offline install
├── index.html                    # Strict CSP header & app mount
├── vite.config.ts                # Vite config + custom offline Service Worker plugin
├── tsconfig.json                 # Strict TypeScript settings
├── package.json
└── src/
    ├── main.tsx                  # React entry point
    ├── App.tsx                   # Top-level state, upload/paste & lifecycle manager
    ├── index.css                 # Minimalist dark editorial design system & local fonts
    ├── vite-env.d.ts
    ├── types/
    │   ├── ascii.ts              # Shared strict TypeScript types
    │   └── gifenc.d.ts           # Type declarations for gifenc
    ├── engine/
    │   ├── charRamp.ts           # Real font glyph profiling & WebGL2 atlas builder
    │   ├── imageLoader.ts        # Validation, EXIF orientation, animated GIF decoder
    │   ├── asciiCore.ts          # Linear-RGB resampling, Sobel & shape matching
    │   ├── asciiWorker.ts        # Dedicated Web Worker (zero-copy buffer transfers)
    │   ├── gifEncoder.ts         # Fast local GIF89a encoder (alpha masks + rgb565)
    │   └── sampleArtwork.ts      # Procedural offline optical study for landing demo
    ├── renderers/
    │   ├── animationModel.ts     # Pure deterministic Stage 1 & Stage 2 cell math
    │   ├── asciiWebGLRenderer.ts # GPU instanced WebGL2 renderer
    │   ├── asciiCanvasRenderer.ts# Deterministic Canvas 2D renderer & PNG/JPEG export
    │   └── svgExporter.ts        # Vector <text>/<tspan> SVG generator
    ├── components/
    │   ├── Header.tsx            # Brand, image metrics, offline pill & primary actions
    │   ├── LandingView.tsx       # Editorial hero, live ASCII demo & drop zone
    │   ├── DropZone.tsx          # Click, drag-and-drop & staged preview
    │   ├── WorkspaceView.tsx     # Aspect-preserving stage, zoom HUD & processing overlay
    │   ├── AsciiStage.tsx        # RAF loop, WebGL2/Canvas2D switcher & reveal tracker
    │   ├── OriginalThumbnail.tsx # Separate collapsible corner reference image
    │   ├── PlaybackBar.tsx       # Play/Pause, Replay, Static & animation mode pills
    │   ├── ExportModal.tsx       # PNG / JPEG / SVG / GIF / Copy text dialog
    │   ├── ErrorBanner.tsx       # Inline accessible error alert
    │   └── PrivacyFooter.tsx     # Explicit local-processing privacy notice
    ├── hooks/
    │   ├── useAsciiProcessor.ts  # Worker lifecycle, progress & CPU fallback
    │   └── useServiceWorker.ts   # SW registration & online/offline status
    └── utils/
        ├── download.ts           # Blob download & canvas.toBlob helpers
        └── format.ts             # Byte/number/filename/hex/clamp helpers
```

---

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Start dev server
npm run dev

# 3. Type-check only
npm run typecheck

# 4. Build production bundle (outputs dist/ + generated dist/sw.js)
npm run build

# 5. Preview the production bundle locally (with Service Worker active)
npm run preview
```

---

## GitHub Pages Deployment

This repository includes [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) configured for Vite's relative `base: './'` build output:

1. Open your repository on GitHub: **Settings → Pages**.
2. Under **Build and deployment → Source**, select **GitHub Actions**.
3. Push to `main` (or trigger **Actions → Deploy ASCII REALITY to GitHub Pages → Run workflow**).

Your deployed site will be published at `https://bhaveshsainaidu.github.io/ASCII-REALITY/` with offline Service Worker caching enabled over HTTPS.

---

## Verification Summary

Verified against the built `dist/` bundle in headless Chrome (`1440×900` desktop & `390×844` mobile):
- **Errors & Network Isolation:** `0` console errors, `0` page errors, `0` external network requests (`42` strictly local requests).
- **Inputs Tested:** Portrait JPEG (`1000×1200` → `206×154 · 31,724 glyphs` in `~100 ms`), transparent PNG, WebP (`1280×720`), small PNG (`120×80` → capped at `120×50`, no upscaling), 4K JPEG (`3840×2160` → `301×106 · 31,906 glyphs` in `~87 ms`), 4-frame animated GIF (`4 sampled frames preserved`), and unsupported `.txt` rejection alert.
- **Exports Verified:** Solid PNG (`2266×2710`), transparent PNG (alpha `0–255`), JPEG (`2266×2710`), pure vector SVG (`154 <text>` rows, `4,306 <tspan>` runs, `0` `<image>` elements), and animated GIF (`412×462`, `39` frames).
- **Offline Check:** Service Worker `activated`; full page reload and local image conversion succeeded with network disabled.

---

## Privacy Statement

> Your images never leave your device. All conversion and exports happen locally.
