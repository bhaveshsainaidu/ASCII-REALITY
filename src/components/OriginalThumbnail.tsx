import { useState } from 'react';
import type { LoadedImageInfo } from '../types/ascii';

interface OriginalThumbnailProps {
  imageInfo: LoadedImageInfo;
}

/**
 * Displays the original photograph in a separate corner reference frame —
 * never layered underneath the ASCII artwork.
 */
export function OriginalThumbnail({ imageInfo }: OriginalThumbnailProps) {
  const [expanded, setExpanded] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  if (collapsed) {
    return (
      <div className="reference-card reference-card--collapsed">
        <div className="reference-card-header">
          <button
            type="button"
            className="reference-icon-btn"
            onClick={() => setCollapsed(false)}
            aria-label="Show original reference image"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 10, letterSpacing: '0.1em' }}
          >
            <span>Original</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <aside
      className={`reference-card ${expanded ? 'reference-card--expanded' : ''}`}
      aria-label="Original uploaded image reference"
    >
      <div className="reference-card-header">
        <span>Original</span>
        <div style={{ display: 'inline-flex', gap: 4 }}>
          <button
            type="button"
            className="reference-icon-btn"
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? 'Shrink reference image' : 'Enlarge reference image'}
            title={expanded ? 'Shrink' : 'Enlarge'}
          >
            {expanded ? '−' : '+'}
          </button>
          <button
            type="button"
            className="reference-icon-btn"
            onClick={() => setCollapsed(true)}
            aria-label="Hide reference image"
            title="Hide"
          >
            ×
          </button>
        </div>
      </div>
      <img
        src={imageInfo.objectUrl}
        alt={`Original reference: ${imageInfo.name}`}
        className="reference-img"
      />
    </aside>
  );
}
