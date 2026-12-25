import { useEffect, useState } from 'react';
import type { AsciiGrid, LoadedImageInfo } from '../types/ascii';
import { getGlyphProfile } from '../engine/charRamp';
import { buildAsciiGrid } from '../engine/asciiCore';
import { generateSampleArtwork } from '../engine/sampleArtwork';
import { DropZone } from './DropZone';
import { AsciiStage } from './AsciiStage';
import { ErrorBanner } from './ErrorBanner';

interface LandingViewProps {
  stagedImage: LoadedImageInfo | null;
  onFileSelected: (file: File) => void;
  onTrySample: () => void;
  onGenerate: () => void;
  isProcessing: boolean;
  isDecoding: boolean;
  error: string | null;
  onDismissError: () => void;
}

export function LandingView({
  stagedImage,
  onFileSelected,
  onTrySample,
  onGenerate,
  isProcessing,
  isDecoding,
  error,
  onDismissError,
}: LandingViewProps) {
  const [demoGrid, setDemoGrid] = useState<AsciiGrid | null>(null);
  const [demoSourceUrl, setDemoSourceUrl] = useState<string | null>(null);
  const [showOriginalDemo, setShowOriginalDemo] = useState(false);

  // Build live landing demonstration purely client-side through the real ASCII engine
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const profile = await getGlyphProfile();
        if (cancelled) return;
        const sample = generateSampleArtwork(720, 480);
        const grid = buildAsciiGrid(
          sample.pixels,
          sample.width,
          sample.height,
          profile,
          12500
        );
        if (!cancelled) {
          setDemoSourceUrl(sample.dataUrl);
          setDemoGrid(grid);
        }
      } catch {
        // Non-fatal: landing remains fully functional without demo preview
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="landing">
      <div className="landing-grid">
        <section>
          <div className="landing-eyebrow">
            <span className="status-dot status-dot--ready" aria-hidden="true" />
            <span>Offline Full-Colour ASCII Studio</span>
          </div>

          <h1 className="landing-headline">Reality, written in characters.</h1>
          <p className="landing-subtitle">
            Transform photographs into living, full-colour ASCII art.
          </p>

          {error && (
            <div style={{ marginBottom: 16 }}>
              <ErrorBanner message={error} onDismiss={onDismissError} />
            </div>
          )}

          <DropZone
            stagedImage={stagedImage}
            onFileSelected={onFileSelected}
            onTrySample={onTrySample}
            onGenerate={onGenerate}
            isProcessing={isProcessing}
            isDecoding={isDecoding}
          />

          <div className="privacy-line">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="11" width="18" height="11" rx="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
            <span>
              Your images never leave your device. All conversion and exports happen locally.
            </span>
          </div>
        </section>

        <section aria-label="Live ASCII reconstruction demonstration">
          <div className="demo-frame">
            <div className="demo-canvas-wrap">
              {demoGrid ? (
                <AsciiStage
                  grid={demoGrid}
                  mode="living"
                  isPlaying={true}
                  replayToken={0}
                />
              ) : (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: 'var(--font-mono)',
                    fontSize: 11,
                    color: 'var(--ink-muted)',
                    letterSpacing: '0.1em',
                  }}
                >
                  INITIALIZING TYPOGRAPHY ENGINE…
                </div>
              )}

              {showOriginalDemo && demoSourceUrl && (
                <>
                  <img
                    src={demoSourceUrl}
                    alt="Original procedural optical study before ASCII reconstruction"
                    className="demo-source-overlay"
                  />
                  <span className="demo-compare-tag">Original source</span>
                </>
              )}
            </div>
            <div className="demo-footer">
              <span>
                {demoGrid
                  ? `Live reconstruction · ${demoGrid.cols}×${demoGrid.rows} actual glyphs`
                  : 'Procedural optical study'}
              </span>
              {demoSourceUrl && (
                <button
                  type="button"
                  className="demo-toggle"
                  onClick={() => setShowOriginalDemo((v) => !v)}
                  aria-pressed={showOriginalDemo}
                >
                  {showOriginalDemo ? 'View ASCII' : 'View original'}
                </button>
              )}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
