import { useCallback, useRef, useState } from 'react';
import type { LoadedImageInfo } from '../types/ascii';
import { formatBytes } from '../utils/format';

interface DropZoneProps {
  stagedImage: LoadedImageInfo | null;
  onFileSelected: (file: File) => void;
  onTrySample: () => void;
  onGenerate: () => void;
  isProcessing: boolean;
  isDecoding: boolean;
}

export function DropZone({
  stagedImage,
  onFileSelected,
  onTrySample,
  onGenerate,
  isProcessing,
  isDecoding,
}: DropZoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const handleFiles = useCallback(
    (files: FileList | null) => {
      const file = files?.[0];
      if (file) {
        onFileSelected(file);
      }
    },
    [onFileSelected]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setDragging(false);
      handleFiles(e.dataTransfer.files);
    },
    [handleFiles]
  );

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDragging(false);
  }, []);

  return (
    <div
      className={`dropzone ${dragging ? 'dropzone--dragging' : ''}`}
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      aria-label="Upload photograph area"
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/bmp,image/gif,image/avif,image/*"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
        hidden
      />

      <div className="dropzone-inner">
        <div className="dropzone-top">
          <p className="dropzone-title">
            {stagedImage ? 'Source ready' : dragging ? 'Release to load image' : 'Drop a photograph'}
          </p>
          <span className="dropzone-formats">JPG · PNG · WEBP · GIF · AVIF · BMP</span>
        </div>

        {stagedImage ? (
          <div className="staged-file">
            <img
              src={stagedImage.objectUrl}
              alt={`Selected source preview: ${stagedImage.name}`}
              className="staged-thumb"
            />
            <div className="staged-meta">
              <p className="staged-name">{stagedImage.name}</p>
              <p className="staged-details">
                {stagedImage.width}×{stagedImage.height} · {formatBytes(stagedImage.fileSizeBytes)}
                {stagedImage.isAnimated ? ` · ${stagedImage.frameCount} frames` : ''}
              </p>
            </div>
            <button
              type="button"
              className="btn btn--quiet btn--sm"
              onClick={() => inputRef.current?.click()}
              disabled={isProcessing || isDecoding}
            >
              Change
            </button>
          </div>
        ) : (
          <p className="dropzone-hint">
            Or browse from your device, paste from clipboard, up to 4K resolution.
          </p>
        )}

        <div className="dropzone-actions">
          {stagedImage ? (
            <button
              type="button"
              className="btn btn--primary btn--lg"
              onClick={onGenerate}
              disabled={isProcessing || isDecoding}
            >
              {isProcessing ? 'Generating…' : 'Generate ASCII'}
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn btn--primary btn--lg"
                onClick={() => inputRef.current?.click()}
                disabled={isProcessing || isDecoding}
              >
                {isDecoding ? 'Loading image…' : 'Upload photograph'}
              </button>
              <button
                type="button"
                className="btn btn--lg"
                onClick={onTrySample}
                disabled={isProcessing || isDecoding}
              >
                Try optical study
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
