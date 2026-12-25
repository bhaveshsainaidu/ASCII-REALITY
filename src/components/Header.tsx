import type { AsciiGrid, LoadedImageInfo } from '../types/ascii';
import type { OfflineStatus } from '../hooks/useServiceWorker';
import { formatNumber } from '../utils/format';

interface HeaderProps {
  imageInfo: LoadedImageInfo | null;
  grid: AsciiGrid | null;
  offlineStatus: OfflineStatus;
  onReset: () => void;
  onReplaceClick: () => void;
  onGenerate: () => void;
  onOpenExport: () => void;
  isProcessing: boolean;
}

export function Header({
  imageInfo,
  grid,
  offlineStatus,
  onReset,
  onReplaceClick,
  onGenerate,
  onOpenExport,
  isProcessing,
}: HeaderProps) {
  const statusLabel =
    offlineStatus === 'offline'
      ? 'Offline mode'
      : offlineStatus === 'ready'
        ? 'Local · Offline ready'
        : 'Local processing';

  return (
    <header className="site-header">
      <button
        type="button"
        className="brand-btn"
        onClick={onReset}
        aria-label="ASCII REALITY — return to landing view"
      >
        <span className="brand-glyph" aria-hidden="true">
          @
        </span>
        <span>ASCII REALITY</span>
      </button>

      {imageInfo && (
        <div className="header-meta" aria-label="Image metrics">
          <span className="header-filename" title={imageInfo.name}>
            {imageInfo.name}
          </span>
          <span className="header-divider" aria-hidden="true">
            /
          </span>
          <span>
            {imageInfo.width}×{imageInfo.height}
          </span>
          {grid && (
            <>
              <span className="header-divider" aria-hidden="true">
                /
              </span>
              <span>
                {grid.cols}×{grid.rows} · {formatNumber(grid.cols * grid.rows)} glyphs
              </span>
            </>
          )}
        </div>
      )}

      <div className="header-actions">
        {!imageInfo ? (
          <div className="status-pill" title="All processing runs locally in your browser">
            <span
              className={`status-dot ${
                offlineStatus === 'offline'
                  ? 'status-dot--offline'
                  : offlineStatus === 'ready'
                    ? 'status-dot--ready'
                    : ''
              }`}
              aria-hidden="true"
            />
            <span>{statusLabel}</span>
          </div>
        ) : (
          <>
            <button
              type="button"
              className="btn btn--quiet"
              onClick={onReplaceClick}
              disabled={isProcessing}
            >
              Replace
            </button>
            <button
              type="button"
              className="btn"
              onClick={onGenerate}
              disabled={isProcessing}
              aria-label="Regenerate ASCII representation"
            >
              {isProcessing ? 'Generating…' : 'Generate'}
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={onOpenExport}
              disabled={!grid || isProcessing}
            >
              Export
            </button>
          </>
        )}
      </div>
    </header>
  );
}
