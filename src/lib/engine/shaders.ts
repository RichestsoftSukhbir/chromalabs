// GLSL ES 3.00 shaders.
// Main pass order: output → source mapping (crop, straighten, perspective, distortion) → retouch spots →
// lens/motion blur → noise reduction, sharpening, defringe → linear light: lens vignetting, calibration,
// white balance, exposure → dehaze → tone, texture, clarity → curves → color mixer / B&W → vibrance,
// saturation → color grading → local masks → glow → post-crop vignette → grain.

export const VERT = `#version 300 es
in vec2 aPos;
uniform vec2 uScale;
uniform vec2 uOffset;
uniform vec4 uUvRect;   // region of the output this quad covers (export tiles)
out vec2 vUv;
void main() {
  vec2 local = aPos * 0.5 + 0.5;
  vUv = uUvRect.xy + vec2(local.x, 1.0 - local.y) * uUvRect.zw;
  gl_Position = vec4(aPos * uScale + uOffset, 0.0, 1.0);
}`;

/** Full-screen pass for building the blur pyramid. */
export const PASS_VERT = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

export const COPY_FRAG = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uSrc;
void main() { o = vec4(texture(uSrc, vUv).rgb, 1.0); }`;

export const BLUR_FRAG = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uSrc;
uniform vec2 uDir;
void main() {
  float w[5] = float[5](0.2270270270, 0.1945945946, 0.1216216216, 0.0540540541, 0.0162162162);
  vec3 c = texture(uSrc, vUv).rgb * w[0];
  for (int i = 1; i < 5; i++) {
    c += texture(uSrc, vUv + uDir * float(i)).rgb * w[i];
    c += texture(uSrc, vUv - uDir * float(i)).rgb * w[i];
  }
  o = vec4(c, 1.0);
}`;

export const FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uImg, uB1, uB2, uB3, uCurve, uMask0, uMask1;
uniform vec2 uImgSize, uFrame, uOutSize;
uniform vec4 uCrop;
uniform int uQuarter;
uniform vec2 uFlip;
uniform float uAngle;
uniform vec4 uGeo;          // vertical, horizontal, aspect, scale  (−1..1, scale 0.5..1.5)
uniform vec2 uGeoOffset;
uniform float uDistort;

uniform float uSplit;
uniform int uBypass, uShowMask, uVisualize;

uniform vec4 uSharpen;      // amount, radius, detail, masking
uniform vec4 uNoise;        // luma, luma detail, color, color detail
uniform vec4 uOptics;       // CA red, CA blue, lens vignetting, midpoint
uniform vec2 uDefringe;

uniform float uTemp, uTint, uExposure, uContrast, uHighlights, uShadows, uWhites, uBlacks;
uniform float uTexture, uClarity, uDehaze, uVibrance, uSaturation;
uniform vec2 uProfile;      // saturation factor, contrast offset
uniform int uMono;
uniform mat3 uCalib;
uniform float uShadowTint;

uniform vec3 uHsl[8];
uniform vec4 uBwA, uBwB;
uniform vec3 uGradeShadow, uGradeMid, uGradeHigh, uGradeGlobal;
uniform vec4 uGradeLum;
uniform float uGradeBalance, uGradeBlend;

uniform vec4 uVig;          // amount, midpoint, roundness, feather
uniform float uVigHigh;
uniform vec3 uGrain;        // amount, size, roughness
uniform vec4 uGlow;         // amount, threshold, spread, warmth
uniform vec4 uLensBlur;     // amount, x, y, range
uniform vec2 uLensBlur2;    // linear flag, angle
uniform vec2 uMotion;       // amount, angle

uniform int uSpotCount;
uniform vec4 uSpotA[16];    // dest x, y, radius, kind (0 heal, 1 clone, 2 red-eye)
uniform vec4 uSpotB[16];    // src x, y, feather, opacity

uniform int uMaskCount;
uniform vec4 uMaskMeta[8];  // shape (0 all, 1 brush, 2 linear, 3 radial), invert, opacity, visible
uniform vec4 uMaskGeo[8];
uniform vec4 uMaskGeo2[8];  // radial angle, radial feather, range kind (0 none, 1 luminance, 2 color)
uniform vec4 uMaskRange[8];
uniform vec4 uMaskAdjA[8];  // exposure, contrast, highlights, shadows
uniform vec4 uMaskAdjB[8];  // whites, blacks, temp, tint
uniform vec4 uMaskAdjC[8];  // saturation, clarity, dehaze, texture

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
const float BANDS[8] = float[8](0.0, 30.0, 60.0, 120.0, 180.0, 230.0, 275.0, 320.0);

vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toSrgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }

vec3 rgb2hsl(vec3 c) {
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
  float l = (mx + mn) * 0.5, d = mx - mn, h = 0.0, s = 0.0;
  if (d > 1e-5) {
    s = l > 0.5 ? d / (2.0 - mx - mn) : d / (mx + mn);
    if (mx == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
    else if (mx == c.g) h = (c.b - c.r) / d + 2.0;
    else h = (c.r - c.g) / d + 4.0;
    h /= 6.0;
  }
  return vec3(h, s, l);
}
float hue2rgb(float p, float q, float t) {
  t = fract(t);
  if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
  if (t < 0.5) return q;
  if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
  return p;
}
vec3 hsl2rgb(vec3 c) {
  if (c.y < 1e-5) return vec3(c.z);
  float q = c.z < 0.5 ? c.z * (1.0 + c.y) : c.z + c.y - c.z * c.y;
  float p = 2.0 * c.z - q;
  return vec3(hue2rgb(p, q, c.x + 1.0 / 3.0), hue2rgb(p, q, c.x), hue2rgb(p, q, c.x - 1.0 / 3.0));
}
float hash(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }

vec2 gdx, gdy;
vec3 srcAt(vec2 uv) { return textureGrad(uImg, uv, gdx, gdy).rgb; }

vec2 outToSource(vec2 uv) {
  vec2 f = uCrop.xy + uv * uCrop.zw;
  vec2 p = (f - 0.5) * uFrame;
  float c = cos(uAngle), s = sin(uAngle);
  p = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  p /= uGeo.w;
  p -= uGeoOffset * uFrame * 0.5;
  p.x *= 1.0 - uGeo.z * 0.25;
  p.y *= 1.0 + uGeo.z * 0.25;
  vec2 n = p / (uFrame * 0.5);
  n.x *= 1.0 + uGeo.x * 0.3 * n.y;
  n.y *= 1.0 + uGeo.y * 0.3 * n.x;
  float aspect = uFrame.x / uFrame.y;
  vec2 rn = n * vec2(aspect, 1.0) / length(vec2(aspect, 1.0));
  n *= 1.0 + uDistort * dot(rn, rn);
  vec2 q = n * 0.5 + 0.5;
  if (uFlip.x > 0.5) q.x = 1.0 - q.x;
  if (uFlip.y > 0.5) q.y = 1.0 - q.y;
  if (uQuarter == 1) return vec2(q.y, 1.0 - q.x);
  if (uQuarter == 2) return vec2(1.0 - q.x, 1.0 - q.y);
  if (uQuarter == 3) return vec2(1.0 - q.y, q.x);
  return q;
}

vec3 toneLum(vec3 v, float hi, float sh, float wh, float bl, float ct) {
  hi /= 100.0; sh /= 100.0; wh /= 100.0; bl /= 100.0; ct /= 100.0;
  float l = dot(v, LUMA), l2 = l;
  float hiM = smoothstep(0.35, 1.0, l), shM = 1.0 - smoothstep(0.0, 0.6, l);
  l2 += hi * 0.28 * hiM * (hi < 0.0 ? l : 1.0 - min(l, 1.0));
  l2 += sh * 0.32 * shM * (sh > 0.0 ? 1.0 - l : l + 0.1);
  l2 += wh * 0.22 * smoothstep(0.55, 1.0, l2);
  l2 += bl * 0.16 * (1.0 - smoothstep(0.0, 0.35, l2));
  float lc = clamp(l2, 0.0, 1.0);
  float sc = lc * lc * (3.0 - 2.0 * lc);
  l2 = ct >= 0.0 ? mix(l2, sc + (l2 - lc), ct * 0.85) : mix(l2, 0.46 + (l2 - 0.46) * 0.55, -ct);
  return v * ((l2 + 0.015) / (l + 0.015));
}

vec3 dehaze(vec3 v, float amt, float dark) {
  if (amt > 0.0) {
    float k = amt * 0.75 * dark;
    v = (v - k) / max(1.0 - k, 0.2);
    return mix(vec3(dot(v, LUMA)), v, 1.0 + amt * 0.25);
  }
  return mix(v, vec3(0.82), -amt * 0.35 * (0.4 + dark));
}

vec3 gains(float temp, float tint) {
  vec3 g = vec3(1.0 + 0.4 * temp, 1.0 - 0.3 * tint, 1.0 - 0.4 * temp);
  return g / dot(g, LUMA);
}

float maskCoverage(int i, vec2 uv, float lsrc, vec3 hsrc) {
  vec4 meta = uMaskMeta[i];
  if (meta.w < 0.5) return 0.0;
  int shape = int(meta.x + 0.5);
  vec4 mt = i < 4 ? texture(uMask0, uv) : texture(uMask1, uv);
  float raster = mt[i - (i / 4) * 4];
  float aspect = uImgSize.x / uImgSize.y;
  float cov = 1.0;
  if (shape == 1) {
    cov = raster;
  } else {
    if (shape == 2) {
      vec2 p0 = uMaskGeo[i].xy, p1 = uMaskGeo[i].zw;
      vec2 d = (p1 - p0) * vec2(aspect, 1.0);
      float t = dot((uv - p0) * vec2(aspect, 1.0), d) / max(dot(d, d), 1e-6);
      cov = 1.0 - smoothstep(0.0, 1.0, t);
    } else if (shape == 3) {
      vec2 d = (uv - uMaskGeo[i].xy) * vec2(aspect, 1.0);
      float a = uMaskGeo2[i].x, cs = cos(a), sn = sin(a);
      d = vec2(cs * d.x + sn * d.y, -sn * d.x + cs * d.y);
      float e = length(d / (uMaskGeo[i].zw * vec2(aspect, 1.0)));
      float fe = max(uMaskGeo2[i].y, 0.01);
      cov = 1.0 - smoothstep(1.0 - fe, 1.0, e);
    }
    cov *= 1.0 - raster;
  }
  if (meta.y > 0.5) cov = 1.0 - cov;
  int rk = int(uMaskGeo2[i].z + 0.5);
  vec4 rg = uMaskRange[i];
  if (rk == 1) {
    float sm = max(rg.z, 0.002);
    cov *= smoothstep(rg.x - sm, rg.x, lsrc) * (1.0 - smoothstep(rg.y, rg.y + sm, lsrc));
  } else if (rk == 2) {
    float hd = abs(hsrc.x * 360.0 - rg.x);
    hd = min(hd, 360.0 - hd);
    cov *= (1.0 - smoothstep(rg.y * 0.5, rg.y, hd)) * smoothstep(rg.z, rg.z + 0.08, hsrc.y);
  }
  return clamp(cov, 0.0, 1.0) * meta.z;
}

vec3 applyLocal(vec3 v, int i, float cov, float lsrc, float l1, float l2, float l3, float dark) {
  vec4 A = uMaskAdjA[i] * cov, B = uMaskAdjB[i] * cov, C = uMaskAdjC[i] * cov;
  vec3 c = toLinear(clamp(v, 0.0, 1.0)) * gains(B.z / 100.0, B.w / 100.0) * exp2(A.x);
  v = toSrgb(c);
  if (C.z != 0.0) v = dehaze(v, C.z / 100.0, dark);
  v = toneLum(v, A.z, A.w, B.x, B.y, A.y);
  float l = clamp(dot(v, LUMA), 0.0, 1.0);
  float midW = 1.0 - pow(abs(2.0 * l - 1.0), 2.0);
  v += (l1 - l2) * C.w / 100.0 * 1.6 + (lsrc - l3) * C.y / 100.0 * 0.9 * midW;
  l = dot(v, LUMA);
  return mix(vec3(l), v, 1.0 + C.x / 100.0);
}

void main() {
  vec2 uv = outToSource(vUv);
  gdx = dFdx(uv); gdy = dFdy(uv);
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) { outColor = vec4(0.08, 0.08, 0.085, 1.0); return; }

  vec2 cc = uv - 0.5;
  vec3 src = vec3(srcAt(0.5 + cc * (1.0 + uOptics.x * 0.0015)).r, srcAt(uv).g, srcAt(0.5 + cc * (1.0 + uOptics.y * 0.0015)).b);
  if (uBypass == 1 || (uSplit >= 0.0 && vUv.x < uSplit)) { outColor = vec4(src, 1.0); return; }
  vec3 b1 = texture(uB1, uv).rgb, b2 = texture(uB2, uv).rgb, b3 = texture(uB3, uv).rgb;
  float aspect = uImgSize.x / uImgSize.y;
  float longE = max(uImgSize.x, uImgSize.y);

  // retouch spots
  for (int i = 0; i < 16; i++) {
    if (i >= uSpotCount) break;
    vec4 A = uSpotA[i], B = uSpotB[i];
    float dist = length((uv - A.xy) * uImgSize / longE);
    if (dist >= A.z) continue;
    float w = (1.0 - smoothstep(A.z * (1.0 - B.z), A.z, dist)) * B.w;
    int kind = int(A.w + 0.5);
    if (kind == 2) {
      float gb = (src.g + src.b) * 0.5;
      float redness = smoothstep(1.1, 1.6, src.r / max(gb, 0.02));
      src = mix(src, vec3(gb * 0.85, src.g * 0.9, src.b * 0.9), w * redness);
      continue;
    }
    vec2 suv = B.xy + (uv - A.xy);
    vec3 s = srcAt(suv), s1 = texture(uB1, suv).rgb;
    if (kind == 0) { vec3 diff = texture(uB2, uv).rgb - texture(uB2, suv).rgb; s += diff; s1 += diff; }
    src = mix(src, s, w);
    b1 = mix(b1, s1, w);
  }
  if (uVisualize == 1) { float e = abs(dot(src - b1, LUMA)) * 12.0; outColor = vec4(vec3(clamp(e, 0.0, 1.0)), 1.0); return; }

  // optical blurs act on the source
  if (uLensBlur.x > 0.0) {
    vec2 p = (uv - uLensBlur.yz) * vec2(aspect, 1.0);
    float dist = uLensBlur2.x > 0.5 ? abs(dot(p, vec2(-sin(uLensBlur2.y), cos(uLensBlur2.y)))) : length(p);
    float m = smoothstep(uLensBlur.w, uLensBlur.w + 0.35, dist);
    vec3 bl = mix(b2, b3, smoothstep(0.3, 1.0, m));
    bl += max(bl - 0.75, 0.0) * 1.2 * uLensBlur.x;
    float k = m * uLensBlur.x;
    src = mix(src, bl, k); b1 = mix(b1, bl, k); b2 = mix(b2, bl, k);
  }
  if (uMotion.x > 0.0) {
    vec2 dir = vec2(cos(uMotion.y), -sin(uMotion.y)) * uMotion.x * 0.04 * vec2(1.0 / aspect, 1.0);
    vec3 acc = vec3(0.0);
    for (int k = -6; k <= 6; k++) acc += texture(uB1, uv + dir * float(k) / 6.0).rgb;
    acc /= 13.0;
    float k2 = min(1.0, uMotion.x * 3.0);
    src = mix(src, acc, k2); b1 = mix(b1, acc, k2);
  }

  // detail
  float ls = dot(src, LUMA), l1 = dot(b1, LUMA), l2 = dot(b2, LUMA), l3 = dot(b3, LUMA);
  if (uNoise.x > 0.0) {
    float w = uNoise.x * (1.0 - smoothstep(0.0, 0.015 + 0.12 * (1.0 - uNoise.y), abs(ls - l1)));
    src += (l1 - ls) * w;
    ls = dot(src, LUMA);
  }
  if (uNoise.z > 0.0) src = ls + mix(src - ls, mix(b2 - l2, b1 - l1, uNoise.w), uNoise.z);
  if (uSharpen.x > 0.0) {
    vec3 bl = mix(b1, b2, clamp((uSharpen.y - 0.5) / 2.5, 0.0, 1.0));
    float mask = uSharpen.w > 0.0 ? smoothstep(uSharpen.w * 0.04, uSharpen.w * 0.04 + 0.03, abs(l1 - l2)) : 1.0;
    vec3 det = src - bl;
    src += mix(det * 0.6, det * 1.4, uSharpen.z) * uSharpen.x * mask;
  }
  if (uDefringe.x + uDefringe.y > 0.0) {
    vec3 h = rgb2hsl(clamp(src, 0.0, 1.0));
    float edge = clamp(abs(ls - l2) * 6.0, 0.0, 1.0);
    float pw = (1.0 - smoothstep(25.0, 45.0, abs(h.x * 360.0 - 285.0))) * uDefringe.x;
    float gw = (1.0 - smoothstep(20.0, 40.0, abs(h.x * 360.0 - 110.0))) * uDefringe.y;
    src = mix(src, vec3(dot(src, LUMA)), clamp(edge * max(pw, gw), 0.0, 1.0));
  }
  src = clamp(src, 0.0, 1.0);
  vec3 hsrc = rgb2hsl(src);
  float lsrc = dot(src, LUMA);
  float dark = min(b3.r, min(b3.g, b3.b));

  // linear light
  vec3 c = toLinear(src);
  if (uOptics.z != 0.0) {
    vec2 q = cc * 2.0 * vec2(aspect, 1.0) / length(vec2(aspect, 1.0));
    c *= 1.0 + uOptics.z * 0.8 * smoothstep(uOptics.w * 0.8, 1.0, length(q));
  }
  c = max(uCalib * c, 0.0);
  if (uShadowTint != 0.0) c.g *= 1.0 - uShadowTint * 0.25 * (1.0 - smoothstep(0.0, 0.25, dot(c, LUMA)));
  c *= gains(uTemp / 100.0, uTint / 100.0) * exp2(uExposure);

  vec3 v = toSrgb(c);
  if (uDehaze != 0.0) v = dehaze(v, uDehaze, dark);
  v = toneLum(v, uHighlights, uShadows, uWhites, uBlacks, uContrast + uProfile.y);
  float l = clamp(dot(v, LUMA), 0.0, 1.0);
  float midW = 1.0 - pow(abs(2.0 * l - 1.0), 2.0);
  v += (l1 - l2) * uTexture * 1.6 + (lsrc - l3) * uClarity * 0.9 * midW;

  // curves
  v = clamp(v, 0.0, 1.0);
  v = vec3(texture(uCurve, vec2(v.r * 255.0 / 256.0 + 0.5 / 256.0, 0.5)).r,
           texture(uCurve, vec2(v.g * 255.0 / 256.0 + 0.5 / 256.0, 0.5)).g,
           texture(uCurve, vec2(v.b * 255.0 / 256.0 + 0.5 / 256.0, 0.5)).b);

  // color mixer
  vec3 h = rgb2hsl(v);
  float hueDeg = h.x * 360.0, wsum = 0.0;
  vec3 acc = vec3(0.0);
  float bwMix = 0.0;
  float bw[8] = float[8](uBwA.x, uBwA.y, uBwA.z, uBwA.w, uBwB.x, uBwB.y, uBwB.z, uBwB.w);
  for (int i = 0; i < 8; i++) {
    float d = abs(hueDeg - BANDS[i]); d = min(d, 360.0 - d);
    float w = max(0.0, 1.0 - d / 45.0); w = w * w * (3.0 - 2.0 * w);
    acc += uHsl[i] * w; bwMix += bw[i] * w; wsum += w;
  }
  if (wsum > 0.0) { acc /= max(wsum, 1.0); bwMix /= max(wsum, 1.0); }
  float satGate = smoothstep(0.02, 0.25, h.y);
  if (uMono == 1) {
    float g = dot(v, LUMA) * (1.0 + bwMix * h.y * 0.9);
    v = vec3(clamp(g, 0.0, 1.0));
  } else {
    h.x = fract(h.x + acc.x * satGate * 30.0 / 360.0);
    h.y = clamp(h.y * (1.0 + acc.y * satGate), 0.0, 1.0);
    h.z = clamp(h.z + acc.z * satGate * 0.18 * h.y, 0.0, 1.0);
    v = hsl2rgb(h);
    float lum = dot(v, LUMA);
    float sat = max(v.r, max(v.g, v.b)) - min(v.r, min(v.g, v.b));
    float skin = 1.0 - 0.5 * smoothstep(0.0, 1.0, 1.0 - abs(hueDeg - 25.0) / 25.0);
    v = mix(vec3(lum), v, uProfile.x * (1.0 + (uVibrance / 100.0) * (1.0 - sat) * skin + uSaturation / 100.0));
  }

  // color grading
  float lumG = clamp(dot(v, LUMA), 0.0, 1.0);
  float bal = uGradeBalance / 100.0 * 0.25;
  float blend = 0.35 + 0.65 * uGradeBlend / 100.0;
  float wS = 1.0 - smoothstep(0.0, 0.5 + bal + 0.25 * blend, lumG);
  float wH = smoothstep(0.5 + bal - 0.25 * blend, 1.0, lumG);
  float wM = clamp(1.0 - wS - wH, 0.0, 1.0);
  v += uGradeShadow * wS + uGradeMid * wM + uGradeHigh * wH + uGradeGlobal;
  v += vec3(uGradeLum.x * wS + uGradeLum.y * wM + uGradeLum.z * wH + uGradeLum.w) * 0.25;

  // local masks
  vec3 overlay = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    if (i >= uMaskCount) break;
    float cov = maskCoverage(i, uv, lsrc, hsrc);
    if (i == uShowMask) overlay = vec3(cov);
    if (cov <= 0.002) continue;
    v = applyLocal(v, i, cov, lsrc, l1, l2, l3, dark);
  }

  // glow
  if (uGlow.x > 0.0) {
    vec3 gb = mix(b2, b3, uGlow.z);
    vec3 add = max(gb - uGlow.y, 0.0) / max(1.0 - uGlow.y, 0.05);
    vec3 tint = mix(vec3(1.0), uGlow.w > 0.0 ? vec3(1.0, 0.82, 0.6) : vec3(0.68, 0.84, 1.0), abs(uGlow.w));
    v = 1.0 - (1.0 - clamp(v, 0.0, 1.0)) * (1.0 - clamp(add * tint * uGlow.x, 0.0, 1.0));
  }

  // post-crop vignette, measured on the output frame
  if (uVig.x != 0.0) {
    vec2 p = (vUv - 0.5) * 2.0;
    float oa = uOutSize.x / uOutSize.y;
    vec2 q = uVig.z >= 0.0 ? mix(p, p * vec2(oa, 1.0) / max(oa, 1.0), uVig.z) : p;
    float pw = 2.0 + max(-uVig.z, 0.0) * 6.0;
    float e = pow(pow(abs(q.x), pw) + pow(abs(q.y), pw), 1.0 / pw) / pow(2.0, 1.0 / pw);
    float inner = uVig.y * 0.95;
    float m = smoothstep(inner, inner + max(uVig.w, 0.02) * 0.9 + 0.05, e);
    if (uVig.x < 0.0) {
      float protect = uVigHigh * smoothstep(0.6, 1.0, dot(v, LUMA));
      v *= 1.0 + uVig.x * m * (1.0 - protect);
    } else {
      v = mix(v, vec3(1.0), uVig.x * m * 0.85);
    }
  }

  // grain in output pixels, so it keeps its size at any zoom and on export
  if (uGrain.x > 0.0) {
    vec2 px = vUv * uOutSize;
    float sz = max(uGrain.y / 25.0, 0.5);
    float n1 = hash(floor(px / sz)) + hash(floor(px / sz) + 17.3) - 1.0;
    float n2 = hash(floor(px / (sz * 2.5))) - 0.5;
    float n = mix(n1, n2 * 1.6, uGrain.z * 0.6);
    float mw = 1.0 - abs(dot(v, LUMA) * 2.0 - 1.0);
    v += n * uGrain.x * 0.16 * (0.35 + 0.65 * mw);
  }

  v = clamp(v, 0.0, 1.0);
  if (uShowMask >= 0) v = mix(v, vec3(0.95, 0.25, 0.3), overlay.x * 0.55);
  outColor = vec4(v, 1.0);
}`;
