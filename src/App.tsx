import { useCallback, useEffect, useRef, useState } from 'react';
import type { AnimationMode, AsciiGrid, LoadedImageInfo } from './types/ascii';
import { loadImageFile, type DecodedImageResult } from './engine/imageLoader';
import { generateSampleArtwork } from './engine/sampleArtwork';
import { useAsciiProcessor } from './hooks/useAsciiProcessor';
import { useServiceWorker } from './hooks/useServiceWorker';
import { Header } from './components/Header';
import { LandingView } from './components/LandingView';
import { WorkspaceView } from './components/WorkspaceView';
import { ExportModal } from './components/ExportModal';
import { PrivacyFooter } from './components/PrivacyFooter';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function App() {
  const offlineStatus = useServiceWorker();
  const { processPixels, isProcessing, progress, cancel } = useAsciiProcessor();

  const hiddenInputRef = useRef<HTMLInputElement | null>(null);
  const decodedRef = useRef<DecodedImageResult | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  const [imageInfo, setImageInfo] = useState<LoadedImageInfo | null>(null);
  const [grid, setGrid] = useState<AsciiGrid | null>(null);
  const [inWorkspace, setInWorkspace] = useState(false);
  const [isDecoding, setIsDecoding] = useState(false);

  const [mode, setMode] = useState<AnimationMode>(() =>
    prefersReducedMotion() ? 'static' : 'living'
  );
  const [isPlaying, setIsPlaying] = useState(() => !prefersReducedMotion());
  const [replayToken, setReplayToken] = useState(0);
  const [revealProgress, setRevealProgress] = useState(0);

  const [showExport, setShowExport] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3400);
  }, []);

  const revokeCurrentUrl = useCallback(() => {
    if (objectUrlRef.current && objectUrlRef.current.startsWith('blob:')) {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    objectUrlRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      revokeCurrentUrl();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [revokeCurrentUrl]);

  const runConversion = useCallback(
    async (decoded: DecodedImageResult) => {
      setError(null);
      setInWorkspace(true);
      setRevealProgress(0);
      try {
        const result = await processPixels({
          width: decoded.width,
          height: decoded.height,
          pixels: decoded.pixels,
          extraFrames: decoded.extraFrames,
        });
        setGrid(result);
        const reduce = prefersReducedMotion();
        setMode(reduce ? 'static' : 'living');
        setIsPlaying(!reduce);
        setReplayToken((t) => t + 1);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to convert this image. Please try another photograph.'
        );
      }
    },
    [processPixels]
  );

  const handleFileSelected = useCallback(
    async (file: File, autoGenerate = false) => {
      setError(null);
      setIsDecoding(true);
      try {
        const decoded = await loadImageFile(file);
        revokeCurrentUrl();
        objectUrlRef.current = decoded.info.objectUrl;
        decodedRef.current = decoded;
        setImageInfo(decoded.info);
        if (autoGenerate || inWorkspace) {
          setGrid(null);
          await runConversion(decoded);
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Unable to read this image file.'
        );
      } finally {
        setIsDecoding(false);
      }
    },
    [revokeCurrentUrl, inWorkspace, runConversion]
  );

  // Support clipboard image paste anywhere on the app
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void handleFileSelected(blob, true);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleFileSelected]);

  const handleTrySample = useCallback(async () => {
    setError(null);
    setIsDecoding(true);
    try {
      const sample = generateSampleArtwork(960, 640);
      revokeCurrentUrl();
      const approxBytes = Math.round((sample.dataUrl.length * 3) / 4);
      const info: LoadedImageInfo = {
        name: 'optical-study.png',
        mimeType: 'image/png',
        fileSizeBytes: approxBytes,
        width: sample.width,
        height: sample.height,
        objectUrl: sample.dataUrl,
        isAnimated: false,
        frameCount: 1,
      };
      const decoded: DecodedImageResult = {
        info,
        width: sample.width,
        height: sample.height,
        pixels: sample.pixels,
      };
      decodedRef.current = decoded;
      setImageInfo(info);
      setGrid(null);
      await runConversion(decoded);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to generate local optical study.'
      );
    } finally {
      setIsDecoding(false);
    }
  }, [revokeCurrentUrl, runConversion]);

  const handleGenerateClick = useCallback(() => {
    if (decodedRef.current) {
      void runConversion(decodedRef.current);
    }
  }, [runConversion]);

  const handleReset = useCallback(() => {
    cancel();
    revokeCurrentUrl();
    decodedRef.current = null;
    setImageInfo(null);
    setGrid(null);
    setInWorkspace(false);
    setShowExport(false);
    setError(null);
    setRevealProgress(0);
  }, [cancel, revokeCurrentUrl]);

  const handleTogglePlay = useCallback(() => {
    if (mode === 'static') {
      setMode('living');
      setIsPlaying(true);
    } else {
      setIsPlaying((p) => !p);
    }
  }, [mode]);

  const handleReplay = useCallback(() => {
    if (mode === 'static') setMode('living');
    setIsPlaying(true);
    setRevealProgress(0);
    setReplayToken((t) => t + 1);
  }, [mode]);

  const handleSelectMode = useCallback((next: AnimationMode) => {
    setMode(next);
    if (next === 'static') {
      setIsPlaying(false);
      setRevealProgress(1);
    } else {
      setIsPlaying(true);
    }
  }, []);

  return (
    <div className={`app-shell ${inWorkspace ? 'app-shell--workspace' : ''}`}>
      <input
        ref={hiddenInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/bmp,image/gif,image/avif,image/*"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFileSelected(file, true);
          e.target.value = '';
        }}
        hidden
      />

      <Header
        imageInfo={inWorkspace ? imageInfo : null}
        grid={grid}
        offlineStatus={offlineStatus}
        onReset={handleReset}
        onReplaceClick={() => hiddenInputRef.current?.click()}
        onGenerate={handleGenerateClick}
        onOpenExport={() => setShowExport(true)}
        isProcessing={isProcessing || isDecoding}
      />

      {!inWorkspace ? (
        <>
          <LandingView
            stagedImage={imageInfo}
            onFileSelected={(f) => void handleFileSelected(f, false)}
            onTrySample={() => void handleTrySample()}
            onGenerate={handleGenerateClick}
            isProcessing={isProcessing}
            isDecoding={isDecoding}
            error={error}
            onDismissError={() => setError(null)}
          />
          <PrivacyFooter />
        </>
      ) : (
        imageInfo && (
          <WorkspaceView
            imageInfo={imageInfo}
            grid={grid}
            isProcessing={isProcessing}
            progress={progress}
            mode={mode}
            isPlaying={isPlaying}
            replayToken={replayToken}
            revealProgress={revealProgress}
            error={error}
            onDismissError={() => setError(null)}
            onTogglePlay={handleTogglePlay}
            onReplay={handleReplay}
            onSelectMode={handleSelectMode}
            onRevealProgress={setRevealProgress}
          />
        )
      )}

      {showExport && grid && imageInfo && (
        <ExportModal
          grid={grid}
          sourceName={imageInfo.name}
          currentMode={mode}
          onClose={() => setShowExport(false)}
          onSuccess={showToast}
        />
      )}

      {toast && (
        <div className="toast toast--success" role="status" aria-live="polite">
          <span className="status-dot status-dot--ready" aria-hidden="true" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
