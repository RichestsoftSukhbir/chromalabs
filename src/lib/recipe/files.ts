// Preset files: native .chroma (versioned JSON) and XMP from Lightroom / Camera Raw.
// XMP is read with plain pattern matching rather than an XML engine, so a file cannot
// trigger entity expansion, and the parser runs the same in the browser and in tests.

import { ENGINE_VERSION, defaultRecipe, normalize, type Recipe } from './recipe';

export const MAX_PRESET_BYTES = 1024 * 1024;

export type ChromaFile = {
  format: 'chroma-preset';
  version: 1;
  engineVersion: string;
  name: string;
  author: string;
  license: string;
  created: string;
  recipe: Recipe;
};

export function toChromaFile(name: string, recipe: Recipe, author = ''): string {
  const file: ChromaFile = {
    format: 'chroma-preset', version: 1, engineVersion: ENGINE_VERSION,
    name, author, license: 'Personal use', created: new Date().toISOString(), recipe,
  };
  return JSON.stringify(file, null, 2);
}

export function fromChromaFile(text: string): { name: string; recipe: Recipe } {
  if (text.length > MAX_PRESET_BYTES) throw new Error('That preset file is too large');
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new Error('This file is not valid JSON'); }
  const d = data as Partial<ChromaFile> | null;
  if (!d || typeof d !== 'object' || (d.format !== 'chroma-preset' && !d.recipe)) throw new Error('This file is not a ChromaLab preset');
  return { name: String(d.name || 'Imported preset').slice(0, 60), recipe: normalize(d.recipe) };
}

export type XmpResult = { name: string; recipe: Recipe; mapped: string[]; unsupported: string[]; processVersion?: string };

const XMP_MAP: Record<string, keyof Recipe> = {
  Exposure2012: 'exposure', Contrast2012: 'contrast', Highlights2012: 'highlights', Shadows2012: 'shadows',
  Whites2012: 'whites', Blacks2012: 'blacks', Vibrance: 'vibrance', Saturation: 'saturation',
  IncrementalTemperature: 'temp', IncrementalTint: 'tint',
  PostCropVignetteAmount: 'vignette', PostCropVignetteMidpoint: 'vignetteMid', GrainAmount: 'grain', GrainSize: 'grainSize',
};
const XMP_HSL = ['Red', 'Orange', 'Yellow', 'Green', 'Aqua', 'Blue', 'Purple', 'Magenta'];
const ZONE: Record<string, 'shadows' | 'midtones' | 'highlights'> = { Shadow: 'shadows', Midtone: 'midtones', Highlight: 'highlights' };
const IGNORE = /^(Version|ProcessVersion|PresetType|Cluster|UUID|SupportsAmount2?|SupportsColor|SupportsMonochrome|SupportsHighDynamicRange|SupportsNormalDynamicRange|SupportsSceneReferred|SupportsOutputReferred|RequiresRGBTables|ShowInPresets|ShowInQuickActions|CameraModelRestriction|Copyright|ContactInfo|Name|ShortName|SortName|Group|Description|HasSettings|HasCrop|AlreadyApplied|CompatibleVersion|ToneCurveName2012|ToneCurveName|ConvertToGrayscale|CameraProfile|LookTable|Look|Amount|Parameters|.*Digest|WhiteBalance|Temperature|Tint)$/;

const unescapeXml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

export function readXmpValues(text: string): Record<string, string | string[]> {
  const values: Record<string, string | string[]> = {};
  // Elements first: <crs:Key> … </crs:Key>, either plain text or an rdf:Seq / rdf:Alt list
  const elRe = /<crs:(\w+)>([\s\S]*?)<\/crs:\1>/g;
  let m: RegExpExecArray | null;
  const elementSpans: [number, number][] = [];
  while ((m = elRe.exec(text))) {
    const [, key, inner] = m;
    elementSpans.push([m.index, m.index + m[0].length]);
    const items = [...inner.matchAll(/<rdf:li[^>]*>([\s\S]*?)<\/rdf:li>/g)].map((x) => unescapeXml(x[1].trim()));
    if (items.length) values[key] = key === 'Name' ? items[0] : items;
    else if (!/<\w/.test(inner) && inner.trim()) values[key] = unescapeXml(inner.trim());
  }
  // Attributes: crs:Key="value", skipping those nested inside element bodies (e.g. a Look's own Name)
  const attrRe = /\scrs:(\w+)="([^"]*)"/g;
  while ((m = attrRe.exec(text))) {
    const at = m.index;
    if (elementSpans.some(([a, b]) => at > a && at < b)) continue;
    if (!(m[1] in values)) values[m[1]] = unescapeXml(m[2]);
  }
  return values;
}

export function parseXmp(text: string): XmpResult {
  if (text.length > MAX_PRESET_BYTES) throw new Error('That XMP file is too large');
  if (!/camera-raw-settings|crs:/.test(text)) throw new Error('This XMP file has no Camera Raw settings');
  const values = readXmpValues(text);
  const recipe = defaultRecipe();
  const mapped: string[] = [];
  const unsupported: string[] = [];
  const num = (v: string | string[]) => parseFloat(String(v).replace('+', ''));

  for (const [key, raw] of Object.entries(values)) {
    if (IGNORE.test(key)) continue;
    if (XMP_MAP[key] && typeof raw === 'string') {
      const n = num(raw);
      if (Number.isFinite(n)) { (recipe[XMP_MAP[key]] as number) = n; mapped.push(key); }
      continue;
    }
    const hsl = key.match(/^(Hue|Saturation|Luminance)Adjustment(\w+)$/);
    if (hsl && XMP_HSL.includes(hsl[2])) {
      const f = ({ Hue: 'h', Saturation: 's', Luminance: 'l' } as const)[hsl[1] as 'Hue' | 'Saturation' | 'Luminance'];
      recipe.hsl[XMP_HSL.indexOf(hsl[2])][f] = num(raw);
      mapped.push(key);
      continue;
    }
    const cg = key.match(/^ColorGrade(Shadow|Midtone|Highlight|Global)(Hue|Sat|Lum)$/);
    if (cg) {
      if (cg[1] === 'Global') { if (num(raw) !== 0) unsupported.push(key); continue; }
      const f = ({ Hue: 'hue', Sat: 'sat', Lum: 'lum' } as const)[cg[2] as 'Hue' | 'Sat' | 'Lum'];
      recipe.grading[ZONE[cg[1]]][f] = num(raw);
      mapped.push(key);
      continue;
    }
    const split: Record<string, () => void> = {
      ColorGradeBlending: () => { recipe.grading.blend = num(raw); },
      SplitToningShadowHue: () => { recipe.grading.shadows.hue = num(raw); },
      SplitToningShadowSaturation: () => { recipe.grading.shadows.sat = num(raw); },
      SplitToningHighlightHue: () => { recipe.grading.highlights.hue = num(raw); },
      SplitToningHighlightSaturation: () => { recipe.grading.highlights.sat = num(raw); },
      SplitToningBalance: () => { recipe.grading.balance = num(raw); },
    };
    if (split[key]) { split[key](); mapped.push(key); continue; }

    const curve = key.match(/^ToneCurvePV2012(Red|Green|Blue)?$/);
    if (curve) {
      if (Array.isArray(raw)) {
        const pts = raw.map((s) => s.split(',').map((n) => num(n) / 255)).filter((p) => p.length === 2 && p.every(Number.isFinite)) as [number, number][];
        const ch = ({ Red: 'r', Green: 'g', Blue: 'b' } as const)[curve[1] as 'Red' | 'Green' | 'Blue'] ?? 'rgb';
        if (pts.length >= 2) { recipe.curves[ch] = pts; mapped.push(key); }
      }
      continue;
    }
    // Anything with a non-neutral value that this engine cannot render is reported, never silently dropped
    if (Array.isArray(raw)) { if (raw.length) unsupported.push(key); continue; }
    const n = num(raw);
    if (Number.isFinite(n) ? n !== 0 : raw !== '' && raw !== 'False') unsupported.push(key);
  }

  if (values.ConvertToGrayscale === 'True') { recipe.saturation = -100; mapped.push('ConvertToGrayscale'); }
  if (values.Temperature && !values.IncrementalTemperature) unsupported.push('Temperature (absolute Kelvin, raw files only)');
  if (typeof values.CameraProfile === 'string' && !/^Adobe (Standard|Color)$/.test(values.CameraProfile)) unsupported.push(`CameraProfile (${values.CameraProfile})`);

  const name = typeof values.Name === 'string' ? values.Name.slice(0, 60) : 'Imported XMP';
  const processVersion = typeof values.ProcessVersion === 'string' ? values.ProcessVersion : undefined;
  return { name, recipe: normalize(recipe), mapped, unsupported: [...new Set(unsupported)], processVersion };
}
