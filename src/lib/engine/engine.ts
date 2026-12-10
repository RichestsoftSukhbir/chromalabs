// ChromaLab image engine: WebGL 2, independent of React.
// setImage builds a three-level blur pyramid from the original (used by texture, clarity, dehaze,
// sharpening, noise reduction, healing, glow and lens blur). setRecipe sets uniforms, rebuilds the
// tone lookup and rasterises brush masks when they change. draw/renderRegion run the main pass.

import { buildToneLUT } from './curves';
import { BLUR_FRAG, COPY_FRAG, FRAG, PASS_VERT, VERT } from './shaders';
import { frameSize, outputSize, type Recipe } from '@/lib/recipe/recipe';
import { MaskRasterizer } from './masks';
import { WEBGL2_ATTRIBUTES } from '@/lib/use-client';

export type View = { scale: number; cx: number; cy: number };
export type Histogram = { r: Uint32Array; g: Uint32Array; b: Uint32Array; l: Uint32Array; clipLo: number; clipHi: number };
export type ImageSource = TexImageSource & { width: number; height: number };
type Fbo = { fb: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number };
export type DrawOptions = { split?: number; bypass?: boolean; showMask?: number; visualize?: boolean; uncropped?: boolean; viewport?: [number, number, number, number]; clear?: boolean };

/** Hue (0..360) and amount (0..100) → a small, roughly luminance-neutral RGB offset. */
export function gradeOffset(hue: number, sat: number): [number, number, number] {
  const a = (hue / 360) * Math.PI * 2;
  const r = Math.cos(a), g = Math.cos(a - (2 * Math.PI) / 3), b = Math.cos(a + (2 * Math.PI) / 3);
  const k = (sat / 100) * 0.12;
  const mean = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return [(r - mean) * k, (g - mean) * k, (b - mean) * k];
}

/** Calibration: rotate and scale each primary around the grey axis, luminance preserved. Column-major mat3. */
export function calibrationMatrix(r: Recipe): Float32Array {
  const LUMA = [0.2126, 0.7152, 0.0722];
  const prim = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const params = [[r.calRedHue, r.calRedSat], [r.calGreenHue, r.calGreenSat], [r.calBlueHue, r.calBlueSat]];
  const out = new Float32Array(9);
  const k = 1 / Math.sqrt(3);
  prim.forEach((p, i) => {
    const [hue, sat] = params[i];
    const y = p[0] * LUMA[0] + p[1] * LUMA[1] + p[2] * LUMA[2];
    let c = [p[0] - y, p[1] - y, p[2] - y];
    const th = (hue / 100) * (Math.PI / 6);
    const cos = Math.cos(th), sin = Math.sin(th);
    // Rodrigues rotation around (1,1,1)/√3
    // axis × c, with axis = (k, k, k)
    const cross = [k * (c[2] - c[1]), k * (c[0] - c[2]), k * (c[1] - c[0])];
    const dot = k * (c[0] + c[1] + c[2]);
    c = c.map((v, j) => v * cos + cross[j] * sin + k * dot * (1 - cos));
    const sf = 1 + sat / 100;
    for (let j = 0; j < 3; j++) out[i * 3 + j] = y + c[j] * sf;
  });
  return out;
}

const PROFILE: Record<string, [number, number]> = {
  color: [1, 0], vivid: [1.22, 10], neutral: [0.9, -14], portrait: [0.94, -6], landscape: [1.15, 8], flat: [0.82, -38], monochrome: [1, 4],
};

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) || 'Shader compile failed');
  return sh;
}

function program(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const p = gl.createProgram()!;
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'Program link failed');
  return p;
}

function uniforms(gl: WebGL2RenderingContext, p: WebGLProgram) {
  const u: Record<string, WebGLUniformLocation | null> = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i)!;
    u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name);
  }
  return u;
}

export class Engine {
  readonly canvas: HTMLCanvasElement | OffscreenCanvas;
  readonly gl: WebGL2RenderingContext;
  readonly maxTex: number;
  /** source size */
  width = 0;
  height = 0;
  /** rendered output size (after crop and quarter turns) */
  outWidth = 0;
  outHeight = 0;
  private frameW = 0;
  private frameH = 0;
  private recipe: Recipe | null = null;
  private main: WebGLProgram;
  private copy: WebGLProgram;
  private blur: WebGLProgram;
  private u: Record<string, WebGLUniformLocation | null>;
  private uCopy: Record<string, WebGLUniformLocation | null>;
  private uBlur: Record<string, WebGLUniformLocation | null>;
  private imgTex: WebGLTexture;
  private curveTex: WebGLTexture;
  private blurTex: WebGLTexture[] = [];
  private maskTex: WebGLTexture[] = [];
  private curveKey = '';
  private histFbo: Fbo | null = null;
  private lost = false;
  private raster = new MaskRasterizer();

  constructor(canvas: HTMLCanvasElement | OffscreenCanvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', WEBGL2_ATTRIBUTES) as WebGL2RenderingContext | null;
    if (!gl) throw new Error('WebGL 2 is not available in this browser');
    this.gl = gl;
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    if ('addEventListener' in canvas) canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });

    this.main = program(gl, VERT, FRAG);
    this.copy = program(gl, PASS_VERT, COPY_FRAG);
    this.blur = program(gl, PASS_VERT, BLUR_FRAG);
    this.u = uniforms(gl, this.main);
    this.uCopy = uniforms(gl, this.copy);
    this.uBlur = uniforms(gl, this.blur);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    gl.useProgram(this.main);
    const units: [string, number][] = [['uImg', 0], ['uCurve', 1], ['uB1', 2], ['uB2', 3], ['uB3', 4], ['uMask0', 5], ['uMask1', 6]];
    for (const [name, unit] of units) gl.uniform1i(this.u[name], unit);

    this.imgTex = gl.createTexture()!;
    this.curveTex = this.texture(256, 1);
    this.maskTex = [this.texture(1, 1), this.texture(1, 1)];
    this.blurTex = [this.texture(1, 1), this.texture(1, 1), this.texture(1, 1)];
  }

  get isLost() { return this.lost || this.gl.isContextLost(); }

  private texture(w: number, h: number, data: ArrayBufferView | null = null) {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  private fbo(w: number, h: number): Fbo {
    const gl = this.gl;
    const tex = this.texture(w, h);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { fb, tex, w, h };
  }

  private freeFbo(f: Fbo, keepTexture = false) {
    this.gl.deleteFramebuffer(f.fb);
    if (!keepTexture) this.gl.deleteTexture(f.tex);
  }

  setImage(source: ImageSource) {
    const gl = this.gl;
    this.width = source.width;
    this.height = source.height;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.imgTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.buildPyramid();
    this.raster.reset();
    if (this.recipe) this.setRecipe(this.recipe);
  }

  /** Three blurred copies of the original at decreasing resolution. */
  private buildPyramid() {
    const gl = this.gl;
    const long = Math.max(this.width, this.height);
    const k1 = Math.min(1, 4096 / long);
    const sizes: [number, number][] = [1, 4, 16].map((d) => [Math.max(4, Math.round((this.width * k1) / d)), Math.max(4, Math.round((this.height * k1) / d))]);
    const steps = [0.6, 1.5, 1.8];
    sizes.forEach(([w, h], level) => {
      const a = this.fbo(w, h), b = this.fbo(w, h);
      gl.viewport(0, 0, w, h);
      gl.useProgram(this.copy);
      gl.uniform1i(this.uCopy.uSrc, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.imgTex);
      gl.bindFramebuffer(gl.FRAMEBUFFER, a.fb);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.useProgram(this.blur);
      gl.uniform1i(this.uBlur.uSrc, 0);
      const passes = level === 2 ? 2 : 1;
      for (let p = 0; p < passes; p++) {
        gl.bindTexture(gl.TEXTURE_2D, a.tex);
        gl.bindFramebuffer(gl.FRAMEBUFFER, b.fb);
        gl.uniform2f(this.uBlur.uDir, steps[level] / w, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.bindTexture(gl.TEXTURE_2D, b.tex);
        gl.bindFramebuffer(gl.FRAMEBUFFER, a.fb);
        gl.uniform2f(this.uBlur.uDir, 0, steps[level] / h);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      gl.deleteTexture(this.blurTex[level]);
      this.blurTex[level] = a.tex;
      this.freeFbo(a, true);
      this.freeFbo(b);
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  setRecipe(r: Recipe) {
    this.recipe = r;
    const gl = this.gl, u = this.u;
    gl.useProgram(this.main);
    if (!this.width) return;

    // geometry
    [this.frameW, this.frameH] = frameSize(this.width, this.height, r.crop);
    [this.outWidth, this.outHeight] = outputSize(this.width, this.height, r.crop);
    gl.uniform2f(u.uImgSize, this.width, this.height);
    gl.uniform2f(u.uFrame, this.frameW, this.frameH);
    gl.uniform1i(u.uQuarter, r.crop.quarter);
    gl.uniform2f(u.uFlip, r.crop.flipH ? 1 : 0, r.crop.flipV ? 1 : 0);
    gl.uniform1f(u.uAngle, ((r.straighten + r.geoRotate) * Math.PI) / 180);
    gl.uniform4f(u.uGeo, r.geoVertical / 100, r.geoHorizontal / 100, r.geoAspect / 100, r.geoScale / 100);
    gl.uniform2f(u.uGeoOffset, r.geoOffsetX / 100, -r.geoOffsetY / 100);
    gl.uniform1f(u.uDistort, -r.lensDistortion / 100 * 0.25);

    // detail and optics
    gl.uniform4f(u.uSharpen, r.sharpenAmount / 100, r.sharpenRadius, r.sharpenDetail / 100, r.sharpenMasking / 100);
    gl.uniform4f(u.uNoise, r.nrLuma / 100, r.nrLumaDetail / 100, r.nrColor / 100, r.nrColorDetail / 100);
    gl.uniform4f(u.uOptics, r.caRed, r.caBlue, r.lensVignette / 100, r.lensVignetteMid / 100);
    gl.uniform2f(u.uDefringe, r.defringePurple / 20, r.defringeGreen / 20);

    // basic
    const [psat, pcon] = PROFILE[r.profile] ?? [1, 0];
    const pa = r.profileAmount / 100;
    gl.uniform2f(u.uProfile, 1 + (psat - 1) * pa, pcon * pa);
    gl.uniform1i(u.uMono, r.profile === 'monochrome' ? 1 : 0);
    gl.uniform1f(u.uTemp, r.temp);
    gl.uniform1f(u.uTint, r.tint);
    gl.uniform1f(u.uExposure, r.exposure);
    gl.uniform1f(u.uContrast, r.contrast);
    gl.uniform1f(u.uHighlights, r.highlights);
    gl.uniform1f(u.uShadows, r.shadows);
    gl.uniform1f(u.uWhites, r.whites);
    gl.uniform1f(u.uBlacks, r.blacks);
    gl.uniform1f(u.uTexture, r.texture / 100);
    gl.uniform1f(u.uClarity, r.clarity / 100);
    gl.uniform1f(u.uDehaze, r.dehaze / 100);
    gl.uniform1f(u.uVibrance, r.vibrance);
    gl.uniform1f(u.uSaturation, r.saturation);
    gl.uniformMatrix3fv(u.uCalib, false, calibrationMatrix(r));
    gl.uniform1f(u.uShadowTint, r.calShadowTint / 100);

    const hsl = new Float32Array(24);
    r.hsl.forEach((b, i) => { hsl[i * 3] = b.h / 100; hsl[i * 3 + 1] = b.s / 100; hsl[i * 3 + 2] = b.l / 100; });
    gl.uniform3fv(u.uHsl, hsl);
    const bw = r.bw.map((v) => v / 100);
    gl.uniform4f(u.uBwA, bw[0], bw[1], bw[2], bw[3]);
    gl.uniform4f(u.uBwB, bw[4], bw[5], bw[6], bw[7]);

    const g = r.grading;
    gl.uniform3fv(u.uGradeShadow, gradeOffset(g.shadows.hue, g.shadows.sat));
    gl.uniform3fv(u.uGradeMid, gradeOffset(g.midtones.hue, g.midtones.sat));
    gl.uniform3fv(u.uGradeHigh, gradeOffset(g.highlights.hue, g.highlights.sat));
    gl.uniform3fv(u.uGradeGlobal, gradeOffset(g.global.hue, g.global.sat * 0.6));
    gl.uniform4f(u.uGradeLum, g.shadows.lum / 100, g.midtones.lum / 100, g.highlights.lum / 100, g.global.lum / 100);
    gl.uniform1f(u.uGradeBalance, g.balance);
    gl.uniform1f(u.uGradeBlend, g.blend);

    // effects
    gl.uniform4f(u.uVig, r.vignette / 100, r.vignetteMid / 100, r.vignetteRound / 100, r.vignetteFeather / 100);
    gl.uniform1f(u.uVigHigh, r.vignetteHighlights / 100);
    gl.uniform3f(u.uGrain, r.grain / 100, r.grainSize, r.grainRough / 100);
    gl.uniform4f(u.uGlow, r.glow / 100, r.glowThreshold / 100 * 0.9, r.glowRadius / 100, r.glowWarmth / 100);
    gl.uniform4f(u.uLensBlur, r.lensBlur / 100, r.lensBlurX / 100, r.lensBlurY / 100, r.lensBlurRange / 100 * 0.6);
    gl.uniform2f(u.uLensBlur2, r.lensBlurLinear, (r.lensBlurAngle * Math.PI) / 180);
    gl.uniform2f(u.uMotion, r.motionBlur / 100, (r.motionAngle * Math.PI) / 180);

    // spots
    const spotA = new Float32Array(64), spotB = new Float32Array(64);
    r.spots.slice(0, 16).forEach((s, i) => {
      spotA.set([s.x, s.y, s.r, s.kind === 'heal' ? 0 : s.kind === 'clone' ? 1 : 2], i * 4);
      spotB.set([s.sx, s.sy, s.feather / 100, s.opacity / 100], i * 4);
    });
    gl.uniform1i(u.uSpotCount, Math.min(16, r.spots.length));
    gl.uniform4fv(u.uSpotA, spotA);
    gl.uniform4fv(u.uSpotB, spotB);

    // masks
    const meta = new Float32Array(32), geo = new Float32Array(32), geo2 = new Float32Array(32), range = new Float32Array(32);
    const adjA = new Float32Array(32), adjB = new Float32Array(32), adjC = new Float32Array(32);
    const masks = r.masks.slice(0, 8);
    masks.forEach((m, i) => {
      const shape = m.kind === 'brush' || m.raster ? 1 : m.kind === 'linear' ? 2 : m.kind === 'radial' ? 3 : 0;
      meta.set([shape, m.invert ? 1 : 0, m.opacity / 100, m.visible ? 1 : 0], i * 4);
      if (m.kind === 'linear') geo.set([m.linear.x0, m.linear.y0, m.linear.x1, m.linear.y1], i * 4);
      if (m.kind === 'radial') geo.set([m.radial.cx, m.radial.cy, m.radial.rx, m.radial.ry], i * 4);
      const rk = m.range.kind === 'luminance' ? 1 : m.range.kind === 'color' ? 2 : 0;
      geo2.set([(m.radial.angle * Math.PI) / 180, m.radial.feather / 100, rk, 0], i * 4);
      if (rk === 1) range.set([m.range.lo / 100, m.range.hi / 100, m.range.smooth / 100, 0], i * 4);
      if (rk === 2) range.set([m.range.hue, m.range.hueRange, m.range.satMin / 100, 0], i * 4);
      const a = m.adjust;
      adjA.set([a.exposure, a.contrast, a.highlights, a.shadows], i * 4);
      adjB.set([a.whites, a.blacks, a.temp, a.tint], i * 4);
      adjC.set([a.saturation, a.clarity, a.dehaze, a.texture], i * 4);
    });
    gl.uniform1i(u.uMaskCount, masks.length);
    gl.uniform4fv(u.uMaskMeta, meta);
    gl.uniform4fv(u.uMaskGeo, geo);
    gl.uniform4fv(u.uMaskGeo2, geo2);
    gl.uniform4fv(u.uMaskRange, range);
    gl.uniform4fv(u.uMaskAdjA, adjA);
    gl.uniform4fv(u.uMaskAdjB, adjB);
    gl.uniform4fv(u.uMaskAdjC, adjC);
    const packed = this.raster.update(masks, this.width, this.height);
    if (packed) {
      for (let t = 0; t < 2; t++) {
        gl.activeTexture(gl.TEXTURE5 + t);
        gl.bindTexture(gl.TEXTURE_2D, this.maskTex[t]);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, packed.w, packed.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, packed.data[t]);
      }
    }

    // tone lookup
    const par = { highlights: r.pcHighlights, lights: r.pcLights, darks: r.pcDarks, shadows: r.pcShadows, split1: r.pcSplit1, split2: r.pcSplit2, split3: r.pcSplit3 };
    const key = JSON.stringify([r.curves, par]);
    if (key !== this.curveKey) {
      this.curveKey = key;
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.curveTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, buildToneLUT(r.curves, par));
    }
  }

  private bind(opts: DrawOptions) {
    const gl = this.gl, u = this.u;
    gl.useProgram(this.main);
    const tex = [this.imgTex, this.curveTex, ...this.blurTex, ...this.maskTex];
    tex.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
    const crop = this.recipe?.crop;
    if (opts.uncropped || !crop) gl.uniform4f(u.uCrop, 0, 0, 1, 1);
    else gl.uniform4f(u.uCrop, crop.x, crop.y, crop.w, crop.h);
    const [ow, oh] = this.displaySize(!!opts.uncropped);
    gl.uniform2f(u.uOutSize, ow, oh);
    gl.uniform1f(u.uSplit, opts.split ?? -1);
    gl.uniform1i(u.uBypass, opts.bypass ? 1 : 0);
    gl.uniform1i(u.uShowMask, opts.showMask ?? -1);
    gl.uniform1i(u.uVisualize, opts.visualize ? 1 : 0);
  }

  /** Output size, or the whole oriented frame while the crop tool is open. */
  displaySize(uncropped = false): [number, number] {
    return uncropped ? [this.frameW || this.width, this.frameH || this.height] : [this.outWidth || this.width, this.outHeight || this.height];
  }

  /** view.scale maps output px → device px; cx, cy is the output centre in device px. */
  draw(view: View, opts: DrawOptions = {}) {
    const gl = this.gl, c = this.canvas;
    if (!this.width || this.isLost) return;
    this.bind(opts);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const [vx, vy, vw, vh] = opts.viewport ?? [0, 0, c.width, c.height];
    gl.viewport(vx, vy, vw, vh);
    if (opts.clear !== false) {
      gl.disable(gl.SCISSOR_TEST);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(vx, vy, vw, vh);
    const [ow, oh] = this.displaySize(!!opts.uncropped);
    gl.uniform2f(this.u.uScale, (ow * view.scale) / vw, (oh * view.scale) / vh);
    gl.uniform2f(this.u.uOffset, (view.cx / vw) * 2 - 1, 1 - (view.cy / vh) * 2);
    gl.uniform4f(this.u.uUvRect, 0, 0, 1, 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.SCISSOR_TEST);
  }

  /** Renders a region of the output (output px) to RGBA bytes, top row first. */
  renderRegion(x: number, y: number, w: number, h: number, outW = Math.round(w), outH = Math.round(h), opts: DrawOptions = {}, target: Fbo | null = null): Uint8Array {
    const gl = this.gl;
    const f = target ?? this.fbo(outW, outH);
    this.bind(opts);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f.fb);
    gl.viewport(0, 0, outW, outH);
    const [ow, oh] = this.displaySize(!!opts.uncropped);
    gl.uniform2f(this.u.uScale, 1, 1);
    gl.uniform2f(this.u.uOffset, 0, 0);
    gl.uniform4f(this.u.uUvRect, x / ow, y / oh, w / ow, h / oh);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const px = new Uint8Array(outW * outH * 4);
    gl.readPixels(0, 0, outW, outH, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!target) this.freeFbo(f);
    const row = outW * 4, flipped = new Uint8Array(px.length);
    for (let r = 0; r < outH; r++) flipped.set(px.subarray(r * row, r * row + row), (outH - 1 - r) * row);
    return flipped;
  }

  /** The whole output at a reduced size, for scoring, scopes and thumbnails. */
  renderSmall(maxEdge = 320, opts: DrawOptions = {}): { px: Uint8Array; w: number; h: number } {
    const [ow, oh] = this.displaySize(!!opts.uncropped);
    const k = Math.min(1, maxEdge / Math.max(ow, oh));
    const w = Math.max(1, Math.round(ow * k)), h = Math.max(1, Math.round(oh * k));
    return { px: this.renderRegion(0, 0, ow, oh, w, h, opts), w, h };
  }

  histogram(): (Histogram & { px: Uint8Array; w: number; h: number }) | null {
    if (!this.width || this.isLost) return null;
    const hw = 320, hh = Math.max(1, Math.round((hw * this.outHeight) / Math.max(1, this.outWidth)));
    if (!this.histFbo || this.histFbo.h !== hh) {
      if (this.histFbo) this.freeFbo(this.histFbo);
      this.histFbo = this.fbo(hw, hh);
    }
    const px = this.renderRegion(0, 0, this.outWidth, this.outHeight, hw, hh, {}, this.histFbo);
    const r = new Uint32Array(256), g = new Uint32Array(256), b = new Uint32Array(256), l = new Uint32Array(256);
    let clipLo = 0, clipHi = 0;
    for (let i = 0; i < px.length; i += 4) {
      r[px[i]]++; g[px[i + 1]]++; b[px[i + 2]]++;
      l[Math.round(0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2])]++;
      if (px[i] <= 1 && px[i + 1] <= 1 && px[i + 2] <= 1) clipLo++;
      if (px[i] >= 254 || px[i + 1] >= 254 || px[i + 2] >= 254) clipHi++;
    }
    const total = px.length / 4;
    return { r, g, b, l, clipLo: clipLo / total, clipHi: clipHi / total, px, w: hw, h: hh };
  }

  /** Full-resolution render, tiled so large images stay inside GPU limits. */
  async renderToCanvas(outW: number, outH: number, onProgress?: (p: number) => void): Promise<HTMLCanvasElement> {
    const tile = Math.min(2048, this.maxTex);
    const canvas = document.createElement('canvas');
    canvas.width = outW; canvas.height = outH;
    const ctx = canvas.getContext('2d')!;
    const sx = this.outWidth / outW, sy = this.outHeight / outH;
    const cols = Math.ceil(outW / tile), rows = Math.ceil(outH / tile);
    let done = 0;
    for (let ty = 0; ty < rows; ty++) {
      for (let tx = 0; tx < cols; tx++) {
        const ox = tx * tile, oy = ty * tile;
        const tw = Math.min(tile, outW - ox), th = Math.min(tile, outH - oy);
        const px = this.renderRegion(ox * sx, oy * sy, tw * sx, th * sy, tw, th);
        ctx.putImageData(new ImageData(new Uint8ClampedArray(px.buffer as ArrayBuffer), tw, th), ox, oy);
        onProgress?.(++done / (cols * rows));
        await new Promise((res) => setTimeout(res, 0));
      }
    }
    return canvas;
  }

  dispose() {
    if (this.histFbo) this.freeFbo(this.histFbo);
    const gl = this.gl;
    [this.imgTex, this.curveTex, ...this.blurTex, ...this.maskTex].forEach((t) => gl.deleteTexture(t));
    [this.main, this.copy, this.blur].forEach((p) => gl.deleteProgram(p));
    // Free the context for throwaway canvases. A canvas still in the page may be
    // reused (React remounts), and a lost context cannot be revived on the same element.
    const attached = typeof HTMLCanvasElement !== 'undefined' && this.canvas instanceof HTMLCanvasElement && this.canvas.isConnected;
    if (!attached) gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

/** Runs a recipe over a source once and returns a new canvas at full output size. */
export async function bakeRecipe(source: ImageSource, recipe: Recipe): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas');
  let e: Engine;
  try { e = new Engine(c); } catch { e = new (await import('./cpu-engine')).CpuEngine(c) as unknown as Engine; }
  try {
    e.setImage(source);
    e.setRecipe(recipe);
    return await e.renderToCanvas(e.outWidth, e.outHeight);
  } finally {
    e.dispose();
  }
}
