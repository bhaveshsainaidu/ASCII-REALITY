/**
 * Generates deterministic, locally synthesized optical colour studies on an
 * offscreen canvas — zero external image URLs or network assets — used solely
 * for the landing page live ASCII demonstration and optional "Try sample".
 */
export function generateSampleArtwork(
  width = 960,
  height = 640
): { pixels: Uint8ClampedArray; width: number; height: number; dataUrl: string } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Canvas 2D unavailable for sample artwork generation.');
  }

  // Deep velvet studio backdrop with subtle atmospheric glow
  const bg = ctx.createRadialGradient(width * 0.5, height * 0.44, 40, width * 0.5, height * 0.5, width * 0.72);
  bg.addColorStop(0, '#2a2232');
  bg.addColorStop(0.45, '#131624');
  bg.addColorStop(1, '#05060a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Diagonal architectural shafts of amber & cobalt light
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const shaft1 = ctx.createLinearGradient(width * 0.12, 0, width * 0.75, height);
  shaft1.addColorStop(0, 'rgba(244, 178, 102, 0.32)');
  shaft1.addColorStop(0.5, 'rgba(224, 96, 84, 0.18)');
  shaft1.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = shaft1;
  ctx.beginPath();
  ctx.moveTo(width * 0.08, 0);
  ctx.lineTo(width * 0.46, 0);
  ctx.lineTo(width * 0.88, height);
  ctx.lineTo(width * 0.36, height);
  ctx.closePath();
  ctx.fill();

  const shaft2 = ctx.createLinearGradient(width * 0.9, 0, width * 0.15, height);
  shaft2.addColorStop(0, 'rgba(72, 168, 255, 0.28)');
  shaft2.addColorStop(0.6, 'rgba(46, 210, 198, 0.16)');
  shaft2.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = shaft2;
  ctx.beginPath();
  ctx.moveTo(width * 0.58, 0);
  ctx.lineTo(width * 0.95, 0);
  ctx.lineTo(width * 0.58, height);
  ctx.lineTo(width * 0.12, height);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Concentric fine studio halo rings (tests edge & curve fidelity)
  const cx = width * 0.5;
  const cy = height * 0.48;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.arc(cx, cy, Math.min(width, height) * (0.29 + i * 0.042), 0, Math.PI * 2);
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(248, 218, 170, 0.22)' : 'rgba(116, 198, 245, 0.18)';
    ctx.lineWidth = i === 0 ? 3 : 1.5;
    ctx.stroke();
  }

  // Sculpted chromatic glass orb (rich skin-like warm tones, cool shadows, crisp speculars)
  const r = Math.min(width, height) * 0.285;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  const sphereBase = ctx.createRadialGradient(
    cx - r * 0.34,
    cy - r * 0.36,
    r * 0.04,
    cx + r * 0.1,
    cy + r * 0.1,
    r * 1.15
  );
  sphereBase.addColorStop(0, '#fff2dd');
  sphereBase.addColorStop(0.22, '#f5ba7a');
  sphereBase.addColorStop(0.46, '#d66858');
  sphereBase.addColorStop(0.7, '#64488e');
  sphereBase.addColorStop(0.9, '#1c3b68');
  sphereBase.addColorStop(1, '#091529');
  ctx.fillStyle = sphereBase;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

  // Subtle internal optical caustic bands
  ctx.globalCompositeOperation = 'screen';
  const caustic1 = ctx.createRadialGradient(cx + r * 0.38, cy + r * 0.34, 4, cx + r * 0.32, cy + r * 0.3, r * 0.72);
  caustic1.addColorStop(0, 'rgba(92, 232, 218, 0.85)');
  caustic1.addColorStop(0.35, 'rgba(54, 148, 232, 0.45)');
  caustic1.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = caustic1;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

  // Inner botanical / iris radial facets
  for (let i = 0; i < 28; i++) {
    const angle = (i / 28) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.fillStyle = i % 3 === 0
      ? 'rgba(255, 224, 178, 0.12)'
      : i % 3 === 1
        ? 'rgba(84, 212, 240, 0.1)'
        : 'rgba(240, 108, 128, 0.1)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r * 0.96, -0.05, 0.05);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Sharp studio rim light & key specular highlight
  const spec = ctx.createRadialGradient(cx - r * 0.36, cy - r * 0.38, 2, cx - r * 0.36, cy - r * 0.38, r * 0.36);
  spec.addColorStop(0, 'rgba(255, 255, 252, 0.98)');
  spec.addColorStop(0.35, 'rgba(255, 240, 210, 0.55)');
  spec.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = spec;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.restore();

  // Outer luminous crescent rim
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  const rim = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  rim.addColorStop(0, 'rgba(255, 232, 198, 0.85)');
  rim.addColorStop(0.5, 'rgba(255, 255, 255, 0.18)');
  rim.addColorStop(1, 'rgba(90, 220, 235, 0.75)');
  ctx.strokeStyle = rim;
  ctx.lineWidth = 3.5;
  ctx.stroke();
  ctx.restore();

  // Two smaller orbiting chromatic spheres for multi-subject depth
  const orbs = [
    { x: cx - r * 1.48, y: cy + r * 0.38, rad: r * 0.24, c0: '#d8f4ff', c1: '#3d9fe8', c2: '#0b2248' },
    { x: cx + r * 1.52, y: cy - r * 0.34, rad: r * 0.19, c0: '#ffe8d6', c1: '#e66c4c', c2: '#3f1120' },
  ];
  for (const orb of orbs) {
    const g = ctx.createRadialGradient(
      orb.x - orb.rad * 0.35,
      orb.y - orb.rad * 0.35,
      2,
      orb.x,
      orb.y,
      orb.rad
    );
    g.addColorStop(0, orb.c0);
    g.addColorStop(0.45, orb.c1);
    g.addColorStop(1, orb.c2);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(orb.x, orb.y, orb.rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ground reflection horizon band
  const horizonY = cy + r * 1.18;
  const floor = ctx.createLinearGradient(0, horizonY - 8, 0, height);
  floor.addColorStop(0, 'rgba(218, 178, 128, 0.26)');
  floor.addColorStop(0.08, 'rgba(90, 148, 210, 0.14)');
  floor.addColorStop(1, 'rgba(4, 6, 12, 0.92)');
  ctx.fillStyle = floor;
  ctx.fillRect(0, horizonY, width, height - horizonY);

  // Crisp light line along horizon
  ctx.strokeStyle = 'rgba(255, 228, 188, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(width * 0.08, horizonY);
  ctx.lineTo(width * 0.92, horizonY);
  ctx.stroke();

  const pixels = new Uint8ClampedArray(ctx.getImageData(0, 0, width, height).data);
  const dataUrl = canvas.toDataURL('image/png');
  return { pixels, width, height, dataUrl };
}
