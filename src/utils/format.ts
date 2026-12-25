export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

export function formatNumber(n: number): string {
  return n.toLocaleString('en-US');
}

export function stripExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  if (idx <= 0) return filename || 'ascii-reality';
  return filename.slice(0, idx);
}

export function sanitizeFilename(name: string): string {
  return stripExtension(name)
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'ascii-reality';
}

export function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    ((1 << 24) | ((r & 255) << 16) | ((g & 255) << 8) | (b & 255))
      .toString(16)
      .slice(1)
  );
}

export function clamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}
