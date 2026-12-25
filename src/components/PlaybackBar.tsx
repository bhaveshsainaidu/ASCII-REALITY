import type { AnimationMode } from '../types/ascii';

const MODES: Array<{ id: AnimationMode; label: string; title: string }> = [
  { id: 'living', label: 'Living', title: 'Combined restrained living typography' },
  { id: 'drift', label: 'Drift', title: 'Subtle sub-cell character movement' },
  { id: 'shimmer', label: 'Shimmer', title: 'Controlled luminance shimmer and highlight sweep' },
  { id: 'wave', label: 'Wave', title: 'Smooth wave-like density transitions' },
  { id: 'glitch', label: 'Glitch', title: 'Very restrained periodic scanline jitter' },
];

interface PlaybackBarProps {
  mode: AnimationMode;
  isPlaying: boolean;
  revealProgress: number;
  processingMs?: number;
  onTogglePlay: () => void;
  onReplay: () => void;
  onSelectMode: (mode: AnimationMode) => void;
}

export function PlaybackBar({
  mode,
  isPlaying,
  revealProgress,
  processingMs,
  onTogglePlay,
  onReplay,
  onSelectMode,
}: PlaybackBarProps) {
  const isStatic = mode === 'static';
  const isRevealing = !isStatic && revealProgress < 1;

  return (
    <div className="playback-bar" role="region" aria-label="Animation playback controls">
      {isRevealing && (
        <div
          className="reveal-hairline"
          style={{ width: `${Math.round(revealProgress * 100)}%` }}
          aria-hidden="true"
        />
      )}

      <div className="playback-group">
        <button
          type="button"
          className={`btn btn--sm ${!isStatic && isPlaying ? 'btn--active' : ''}`}
          onClick={onTogglePlay}
          aria-label={isStatic ? 'Play animation' : isPlaying ? 'Pause animation' : 'Resume animation'}
        >
          {!isStatic && isPlaying ? (
            <>
              <svg width="11" height="11" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
                <rect x="2" y="1.5" width="2.8" height="9" rx="0.5" />
                <rect x="7.2" y="1.5" width="2.8" height="9" rx="0.5" />
              </svg>
              <span>Pause</span>
            </>
          ) : (
            <>
              <svg width="11" height="11" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
                <path d="M2.5 1.5l8 4.5-8 4.5V1.5z" />
              </svg>
              <span>Play</span>
            </>
          )}
        </button>

        <button
          type="button"
          className="btn btn--sm"
          onClick={onReplay}
          aria-label="Replay cinematic ASCII reveal"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
            <path d="M3 3v5h5" />
          </svg>
          <span>Replay</span>
        </button>

        <button
          type="button"
          className={`btn btn--sm ${isStatic ? 'btn--primary' : ''}`}
          onClick={() => onSelectMode('static')}
          aria-pressed={isStatic}
        >
          Static
        </button>
      </div>

      <div className="mode-pills" role="group" aria-label="Animation style">
        {MODES.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`mode-pill ${mode === item.id ? 'mode-pill--active' : ''}`}
            onClick={() => onSelectMode(item.id)}
            aria-pressed={mode === item.id}
            title={item.title}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="playback-note">
        {isRevealing
          ? `Revealing ${Math.round(revealProgress * 100)}%`
          : processingMs !== undefined
            ? `Deterministic · ${processingMs} ms`
            : 'Exact local render'}
      </div>
    </div>
  );
}
