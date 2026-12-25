import type { AnimationMode, AsciiGrid } from '../types/ascii';
import { buildGlyphAtlasCanvas } from '../engine/charRamp';
import { REVEAL_DURATION_SEC } from './animationModel';

const VERTEX_SHADER = `#version 300 es
precision highp float;

// Quad corner in [0..1]
layout(location = 0) in vec2 aCorner;
// Per-cell static/frame instance attributes
layout(location = 1) in vec2 aGridPos;       // (cx, cy)
layout(location = 2) in vec4 aColor;         // sRGB RGBA normalized [0..1]
layout(location = 3) in float aGlyphIdx;     // [0..94]
layout(location = 4) in vec4 aMeta;          // (revealTime, seed, luminance, edgeMag)

uniform vec2 uGridSize;      // (cols, rows)
uniform float uAtlasCols;
uniform float uAtlasRows;
uniform float uMode;         // 0=living, 1=drift, 2=shimmer, 3=wave, 4=glitch, 5=static
uniform float uElapsed;      // seconds since start/replay
uniform float uRevealDone;   // 1.0 when reveal finished, 0.0 during reveal
uniform float uRevealDur;    // reveal duration seconds
uniform float uMaxRank;
uniform float uDensityOrder[96];
uniform float uRankOfGlyph[96];
uniform float uRevealCycle[7];

out vec2 vUv;
out vec4 vColor;

float hash1(float n) {
  return fract(sin(n * 12.9898) * 43758.5453123);
}

void main() {
  float gIdx = aGlyphIdx;
  float alpha = aColor.a;
  float lumMult = 1.0;
  vec2 offset = vec2(0.0);

  if (gIdx < 0.5 || alpha < 0.02) {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    vUv = vec2(0.0);
    vColor = vec4(0.0);
    return;
  }

  float revealTime = aMeta.x;
  float seed = aMeta.y;
  float lum = aMeta.z;
  float edgeMag = aMeta.w;

  vec2 normPos = aGridPos / max(vec2(1.0), uGridSize - vec2(1.0));
  float livingTime = max(0.0, uElapsed - (uRevealDone > 0.5 ? 0.0 : uRevealDur));

  if (uMode < 4.5) {
    // Stage 1: Cinematic ASCII Reveal
    if (uRevealDone < 0.5) {
      float progress = uElapsed / uRevealDur;
      if (progress < 1.0) {
        float local = (progress - revealTime) / 0.24;
        if (local <= 0.0) {
          gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
          vUv = vec2(0.0);
          vColor = vec4(0.0);
          return;
        }
        if (local < 1.0) {
          float eased = 1.0 - pow(1.0 - local, 3.0);
          alpha *= eased;
          if (local < 0.72) {
            int cIdx = int(mod(floor(local * 8.0 + seed * 1.5), 7.0));
            gIdx = uRevealCycle[clamp(cIdx, 0, 6)];
          }
          offset.y += (1.0 - eased) * 0.22 * (seed > 0.5 ? 1.0 : -1.0);
          lumMult = 0.88 + 0.16 * sin(local * 3.14159265);
          livingTime = -1.0; // Skip Stage 2 while this cell is still resolving
        }
      }
    }

    // Stage 2: Subtle Living Typography (strictly identity-preserving)
    if (livingTime >= 0.0) {
      int maxRank = max(1, int(uMaxRank + 0.5));
      int intGlyph = clamp(int(gIdx + 0.5), 0, maxRank);
      int baseRank = int(uRankOfGlyph[intGlyph] + 0.5);

      if (uMode < 0.5) {
        // living
        float shimmer = sin(livingTime * 1.85 + seed * 28.0) * 0.045;
        float bandPos = mod(livingTime * 0.16, 2.4) - 0.7;
        float bandDist = abs(normPos.x * 0.8 + normPos.y * 0.45 - bandPos);
        float bandGlow = bandDist < 0.2
          ? cos((bandDist / 0.2) * 1.5707963) * 0.065 * (0.4 + lum * 0.6)
          : 0.0;
        lumMult = 1.0 + shimmer + bandGlow;
        offset.x = sin(livingTime * 0.9 + normPos.y * 6.0 + seed * 12.0) * 0.022;
        offset.y = cos(livingTime * 0.75 + normPos.x * 6.0 + seed * 10.0) * 0.016;

        if (edgeMag < 0.25 && lum > 0.12 && lum < 0.85) {
          float pulse = sin(livingTime * 2.1 + seed * 190.0);
          if (pulse > 0.992 && baseRank > 2 && baseRank < maxRank - 1) {
            int nextRank = baseRank + (seed > 0.5 ? 1 : -1);
            gIdx = uDensityOrder[clamp(nextRank, 0, maxRank)];
          }
        }
      } else if (uMode < 1.5) {
        // drift
        offset.x = sin(livingTime * 1.25 + normPos.y * 8.0 + seed * 14.0) * 0.065;
        offset.y = cos(livingTime * 1.05 + normPos.x * 7.5 + seed * 11.0) * 0.048;
        lumMult = 1.0 + sin(livingTime * 1.4 + seed * 20.0) * 0.025;
      } else if (uMode < 2.5) {
        // shimmer
        float wave = mod(livingTime * 0.26, 2.2) - 0.6;
        float dist = abs(normPos.x * 0.75 + normPos.y * 0.55 - wave);
        float sweep = dist < 0.22
          ? cos((dist / 0.22) * 1.5707963) * 0.12 * (0.3 + lum * 0.7)
          : 0.0;
        float twinkle = sin(livingTime * 3.1 + seed * 64.0) * 0.055;
        lumMult = 1.0 + sweep + twinkle;
      } else if (uMode < 3.5) {
        // wave
        float w = sin(normPos.x * 9.0 + normPos.y * 4.5 - livingTime * 2.2);
        offset.y = w * 0.04;
        lumMult = 1.0 + w * 0.045;
        if (w > 0.84 && edgeMag < 0.3 && baseRank > 1 && baseRank < maxRank - 1) {
          gIdx = uDensityOrder[min(maxRank, baseRank + 1)];
        } else if (w < -0.84 && edgeMag < 0.3 && baseRank > 2) {
          gIdx = uDensityOrder[max(1, baseRank - 1)];
        }
      } else {
        // glitch (very restrained periodic scanline micro-jitter)
        float cycle = mod(livingTime, 4.6);
        if (cycle > 4.28 && cycle < 4.46) {
          float bandHash = floor(livingTime * 12.0) + floor(aGridPos.y / 3.0) * 17.0;
          float trig = hash1(bandHash);
          if (trig > 0.86) {
            float dir = trig > 0.93 ? 1.0 : -1.0;
            offset.x = dir * 0.55;
            lumMult = 1.09;
            if (trig > 0.96 && baseRank > 2 && baseRank < maxRank - 1) {
              gIdx = uDensityOrder[clamp(baseRank + int(dir), 0, maxRank)];
            }
          }
        }
      }
    }
  }

  vec2 cellPos = aGridPos + offset + aCorner;
  vec2 ndc = (cellPos / uGridSize) * 2.0 - 1.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);

  float gi = floor(gIdx + 0.5);
  float aCol = mod(gi, uAtlasCols);
  float aRow = floor(gi / uAtlasCols);
  vec2 pad = vec2(0.002, 0.002);
  vec2 localUv = clamp(aCorner, pad, vec2(1.0) - pad);
  vUv = (vec2(aCol, aRow) + localUv) / vec2(uAtlasCols, uAtlasRows);
  vColor = vec4(clamp(aColor.rgb * lumMult, 0.0, 1.0), alpha);
}
`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 vUv;
in vec4 vColor;

uniform sampler2D uAtlas;

out vec4 fragColor;

void main() {
  // Subtle alpha gamma counteracts mipmap stroke thinning so live WebGL2 matches Canvas 2D sharpness
  float rawA = texture(uAtlas, vUv).a;
  float glyphAlpha = rawA > 0.01 ? pow(rawA, 0.78) : 0.0;
  float outA = glyphAlpha * vColor.a;
  if (outA < 0.015) discard;
  fragColor = vec4(vColor.rgb, outA);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Failed to create WebGL2 shader.');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || 'Unknown shader compile error';
    gl.deleteShader(shader);
    throw new Error(info);
  }
  return shader;
}

function modeToUniform(mode: AnimationMode): number {
  switch (mode) {
    case 'living': return 0;
    case 'drift': return 1;
    case 'shimmer': return 2;
    case 'wave': return 3;
    case 'glitch': return 4;
    case 'static': return 5;
  }
}

function hexToRgbNorm(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  if (Number.isNaN(num)) return [0.031, 0.031, 0.039];
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

/**
 * GPU-accelerated WebGL2 instanced renderer drawing real rasterized ASCII
 * glyphs from the local bundled monospace font atlas. Automatically cleans up
 * GPU resources on disposal.
 */
export class AsciiWebGLRenderer {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private quadBuf: WebGLBuffer;
  private posBuf: WebGLBuffer;
  private metaBuf: WebGLBuffer;
  private colorBuf: WebGLBuffer;
  private glyphBuf: WebGLBuffer;
  private atlasTex: WebGLTexture;

  private atlasCols = 16;
  private atlasRows = 6;
  private instanceCount = 0;
  private currentGrid: AsciiGrid | null = null;
  private currentFrameIdx = -1;
  private glyphFloatScratch: Float32Array | null = null;

  private uniforms: {
    uGridSize: WebGLUniformLocation | null;
    uAtlasCols: WebGLUniformLocation | null;
    uAtlasRows: WebGLUniformLocation | null;
    uMode: WebGLUniformLocation | null;
    uElapsed: WebGLUniformLocation | null;
    uRevealDone: WebGLUniformLocation | null;
    uRevealDur: WebGLUniformLocation | null;
    uMaxRank: WebGLUniformLocation | null;
    uDensityOrder: WebGLUniformLocation | null;
    uRankOfGlyph: WebGLUniformLocation | null;
    uRevealCycle: WebGLUniformLocation | null;
    uAtlas: WebGLUniformLocation | null;
  };

  constructor(canvas: HTMLCanvasElement, fontFamily: string, fontWeight: number) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      powerPreference: 'default',
      preserveDrawingBuffer: false,
    });
    if (!gl) {
      throw new Error('WebGL2 unavailable.');
    }
    this.gl = gl;

    const vert = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const frag = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    const program = gl.createProgram();
    if (!program) throw new Error('Failed to create WebGL2 program.');
    gl.attachShader(program, vert);
    gl.attachShader(program, frag);
    gl.linkProgram(program);
    gl.deleteShader(vert);
    gl.deleteShader(frag);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(program) || 'Program link failed';
      gl.deleteProgram(program);
      throw new Error(info);
    }
    this.program = program;

    this.uniforms = {
      uGridSize: gl.getUniformLocation(program, 'uGridSize'),
      uAtlasCols: gl.getUniformLocation(program, 'uAtlasCols'),
      uAtlasRows: gl.getUniformLocation(program, 'uAtlasRows'),
      uMode: gl.getUniformLocation(program, 'uMode'),
      uElapsed: gl.getUniformLocation(program, 'uElapsed'),
      uRevealDone: gl.getUniformLocation(program, 'uRevealDone'),
      uRevealDur: gl.getUniformLocation(program, 'uRevealDur'),
      uMaxRank: gl.getUniformLocation(program, 'uMaxRank'),
      uDensityOrder: gl.getUniformLocation(program, 'uDensityOrder'),
      uRankOfGlyph: gl.getUniformLocation(program, 'uRankOfGlyph'),
      uRevealCycle: gl.getUniformLocation(program, 'uRevealCycle'),
      uAtlas: gl.getUniformLocation(program, 'uAtlas'),
    };

    const vao = gl.createVertexArray();
    if (!vao) throw new Error('Failed to create VAO.');
    this.vao = vao;
    gl.bindVertexArray(vao);

    // Unit quad for glyph instance (two triangles)
    const quadBuf = gl.createBuffer();
    if (!quadBuf) throw new Error('Failed to create quad buffer.');
    this.quadBuf = quadBuf;
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]),
      gl.STATIC_DRAW
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const createInstBuf = (loc: number, size: number, type: number, normalized: boolean): WebGLBuffer => {
      const buf = gl.createBuffer();
      if (!buf) throw new Error('Failed to create instance buffer.');
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, type, normalized, 0, 0);
      gl.vertexAttribDivisor(loc, 1);
      return buf;
    };

    this.posBuf = createInstBuf(1, 2, gl.FLOAT, false);
    this.colorBuf = createInstBuf(2, 4, gl.UNSIGNED_BYTE, true);
    this.glyphBuf = createInstBuf(3, 1, gl.FLOAT, false);
    this.metaBuf = createInstBuf(4, 4, gl.FLOAT, false);

    gl.bindVertexArray(null);

    // Build and upload crisp glyph atlas from local monospace font
    const atlas = buildGlyphAtlasCanvas(fontFamily, fontWeight);
    this.atlasCols = atlas.atlasCols;
    this.atlasRows = atlas.atlasRows;

    const tex = gl.createTexture();
    if (!tex) throw new Error('Failed to create glyph atlas texture.');
    this.atlasTex = tex;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    atlas.canvas.width = 0;
    atlas.canvas.height = 0;

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  public uploadGrid(grid: AsciiGrid): void {
    const gl = this.gl;
    this.currentGrid = grid;
    this.currentFrameIdx = -1;
    const { cols, rows, revealTimes, seeds, luminance, edges, densityOrder, rankOfGlyph, chars } = grid;
    const count = cols * rows;
    this.instanceCount = count;

    const positions = new Float32Array(count * 2);
    const meta = new Float32Array(count * 4);
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        const i = cy * cols + cx;
        positions[i * 2] = cx;
        positions[i * 2 + 1] = cy;
        meta[i * 4] = revealTimes[i] ?? 0;
        meta[i * 4 + 1] = seeds[i] ?? 0;
        meta[i * 4 + 2] = luminance[i] ?? 0;
        meta[i * 4 + 3] = edges[i] ?? 0;
      }
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.metaBuf);
    gl.bufferData(gl.ARRAY_BUFFER, meta, gl.STATIC_DRAW);

    this.glyphFloatScratch = new Float32Array(count);
    this.uploadFrameData(grid.glyphs, grid.colors);

    // Upload static ramp uniforms
    gl.useProgram(this.program);
    const densityArr = new Float32Array(96);
    const rankArr = new Float32Array(96);
    for (let i = 0; i < Math.min(95, densityOrder.length); i++) {
      densityArr[i] = densityOrder[i] ?? 0;
      rankArr[i] = rankOfGlyph[i] ?? 0;
    }
    gl.uniform1f(this.uniforms.uMaxRank, Math.max(1, densityOrder.length - 1));
    gl.uniform1fv(this.uniforms.uDensityOrder, densityArr);
    gl.uniform1fv(this.uniforms.uRankOfGlyph, rankArr);

    const revealChars = ['.', ':', '-', '=', '+', '*', '#'];
    const cycleArr = new Float32Array(7);
    for (let i = 0; i < 7; i++) {
      const idx = chars.indexOf(revealChars[i] ?? '.');
      cycleArr[i] = idx >= 0 ? idx : 14;
    }
    gl.uniform1fv(this.uniforms.uRevealCycle, cycleArr);
    gl.uniform2f(this.uniforms.uGridSize, cols, rows);
    gl.uniform1f(this.uniforms.uAtlasCols, this.atlasCols);
    gl.uniform1f(this.uniforms.uAtlasRows, this.atlasRows);
    gl.uniform1f(this.uniforms.uRevealDur, REVEAL_DURATION_SEC);
  }

  private uploadFrameData(glyphs: Uint8Array, colors: Uint8Array): void {
    const gl = this.gl;
    if (!this.glyphFloatScratch || this.glyphFloatScratch.length !== glyphs.length) {
      this.glyphFloatScratch = new Float32Array(glyphs.length);
    }
    for (let i = 0; i < glyphs.length; i++) {
      this.glyphFloatScratch[i] = glyphs[i] ?? 0;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.glyphBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.glyphFloatScratch, gl.DYNAMIC_DRAW);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.colorBuf);
    gl.bufferData(gl.ARRAY_BUFFER, colors, gl.DYNAMIC_DRAW);
  }

  public render(
    canvasWidth: number,
    canvasHeight: number,
    mode: AnimationMode,
    elapsedSec: number,
    revealCompleted: boolean,
    backgroundColor: string,
    sourceFrameIndex = -1
  ): void {
    if (!this.currentGrid || this.instanceCount === 0) return;

    const gl = this.gl;
    if (gl.canvas.width !== canvasWidth || gl.canvas.height !== canvasHeight) {
      gl.canvas.width = canvasWidth;
      gl.canvas.height = canvasHeight;
    }

    if (
      this.currentGrid.frames &&
      sourceFrameIndex >= 0 &&
      sourceFrameIndex < this.currentGrid.frames.length &&
      sourceFrameIndex !== this.currentFrameIdx
    ) {
      const f = this.currentGrid.frames[sourceFrameIndex];
      if (f) {
        this.uploadFrameData(f.glyphs, f.colors);
        this.currentFrameIdx = sourceFrameIndex;
      }
    } else if (sourceFrameIndex === -1 && this.currentFrameIdx !== -1) {
      this.uploadFrameData(this.currentGrid.glyphs, this.currentGrid.colors);
      this.currentFrameIdx = -1;
    }

    gl.viewport(0, 0, canvasWidth, canvasHeight);
    const [br, bg, bb] = hexToRgbNorm(backgroundColor);
    gl.clearColor(br, bg, bb, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(this.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.uniform1i(this.uniforms.uAtlas, 0);
    gl.uniform1f(this.uniforms.uMode, modeToUniform(mode));
    gl.uniform1f(this.uniforms.uElapsed, elapsedSec);
    gl.uniform1f(this.uniforms.uRevealDone, revealCompleted ? 1.0 : 0.0);

    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.instanceCount);
    gl.bindVertexArray(null);
  }

  public dispose(): void {
    const gl = this.gl;
    gl.deleteBuffer(this.quadBuf);
    gl.deleteBuffer(this.posBuf);
    gl.deleteBuffer(this.colorBuf);
    gl.deleteBuffer(this.glyphBuf);
    gl.deleteBuffer(this.metaBuf);
    gl.deleteTexture(this.atlasTex);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.program);
    this.currentGrid = null;
  }
}
