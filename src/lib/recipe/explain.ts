// "Explain my edit": every adjustment written out in plain words.

import { isIdentity } from '@/lib/engine/curves';
import { CHANNELS, HSL_BANDS, ZONES, type Recipe } from './recipe';

export type Explanation = { group: string; name: string; value: string; text: string };

export const signed = (v: number, d = 0) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d);

export function hueName(h: number): string {
  const names: [number, string][] = [[15, 'red'], [45, 'orange'], [70, 'yellow'], [150, 'green'], [195, 'cyan'], [255, 'blue'], [290, 'purple'], [335, 'magenta'], [360, 'red']];
  return (names.find(([max]) => h <= max) ?? names[0])[1];
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function explain(r: Recipe): Explanation[] {
  const out: Explanation[] = [];
  const add = (group: string, name: string, value: string, text: string) => out.push({ group, name, value, text });

  if (r.temp) add('White balance', 'Temp', signed(r.temp), r.temp > 0 ? 'Warms the whole frame, pushing neutrals toward amber' : 'Cools the whole frame, pushing neutrals toward blue');
  if (r.tint) add('White balance', 'Tint', signed(r.tint), r.tint > 0 ? 'Adds magenta, often to cancel a green cast from foliage or fluorescent light' : 'Adds green, often to cancel a magenta cast');
  if (r.exposure) {
    const s = Math.abs(r.exposure);
    add('Light', 'Exposure', `${signed(r.exposure, 2)} EV`, `${r.exposure > 0 ? 'Brightens' : 'Darkens'} every tone by ${s >= 1 ? `${s.toFixed(1)} stops` : `about ${+s.toFixed(2)} of a stop`}`);
  }
  if (r.contrast) add('Light', 'Contrast', signed(r.contrast), r.contrast > 0 ? 'Spreads tones apart: darker darks, brighter lights, more punch' : 'Pulls tones toward the middle for a flatter, softer look');
  if (r.highlights) add('Light', 'Highlights', signed(r.highlights), r.highlights < 0 ? 'Recovers detail in bright areas like sky and skin sheen' : 'Lifts the bright areas further');
  if (r.shadows) add('Light', 'Shadows', signed(r.shadows), r.shadows > 0 ? 'Opens up dark areas to reveal detail' : 'Deepens dark areas for weight and mood');
  if (r.whites) add('Light', 'Whites', signed(r.whites), r.whites > 0 ? 'Sets a brighter white point; watch the histogram for clipping' : 'Lowers the white point for a muted top end');
  if (r.blacks) add('Light', 'Blacks', signed(r.blacks), r.blacks < 0 ? 'Sets a deeper black point for density' : 'Lifts the black point, a matte or faded film look');

  for (const ch of CHANNELS) {
    const pts = r.curves[ch];
    if (isIdentity(pts)) continue;
    const name = { rgb: 'RGB curve', r: 'Red curve', g: 'Green curve', b: 'Blue curve' }[ch];
    const notes: string[] = [];
    if (pts[0][1] > 0.01) notes.push('lifts the blacks for a matte base');
    if (pts[pts.length - 1][1] < 0.99) notes.push('softens the brightest whites');
    const base = ch === 'rgb' ? 'Reshapes contrast across the tonal range' : `Shifts color by tone in the ${name.split(' ')[0].toLowerCase()} channel`;
    add('Curves', name, `${pts.length} pts`, [base, ...notes].join(', '));
  }

  r.hsl.forEach((b, i) => {
    const band = HSL_BANDS[i].label, lower = band.toLowerCase();
    if (b.h) add('Color mixer', `${band} hue`, signed(b.h), `Rotates ${lower} tones toward ${HSL_BANDS[(i + (b.h > 0 ? 1 : 7)) % 8].label.toLowerCase()}`);
    if (b.s) add('Color mixer', `${band} saturation`, signed(b.s), `${b.s > 0 ? 'Intensifies' : 'Mutes'} ${lower} tones only`);
    if (b.l) add('Color mixer', `${band} luminance`, signed(b.l), `${b.l > 0 ? 'Brightens' : 'Darkens'} ${lower} tones only`);
  });

  if (r.vibrance) add('Color', 'Vibrance', signed(r.vibrance), r.vibrance > 0 ? 'Boosts muted colors more than strong ones, protecting skin' : 'Quietly mutes the weaker colors');
  if (r.saturation) add('Color', 'Saturation', signed(r.saturation), r.saturation === -100 ? 'Removes all color for a black and white image' : r.saturation > 0 ? 'Intensifies every color equally' : 'Mutes every color equally');

  for (const z of ZONES) {
    const g = r.grading[z];
    if (g.sat > 0) add('Color grading', cap(z), `${g.hue}° · ${g.sat}`, `Tints the ${z} ${hueName(g.hue)}`);
    if (g.lum) add('Color grading', `${cap(z)} luminance`, signed(g.lum), `${g.lum > 0 ? 'Brightens' : 'Darkens'} the ${z}`);
  }
  if (r.grading.balance) add('Color grading', 'Balance', signed(r.grading.balance), r.grading.balance > 0 ? 'Gives the highlight tint more of the frame' : 'Gives the shadow tint more of the frame');

  if (r.vignette) add('Effects', 'Vignette', signed(r.vignette), r.vignette < 0 ? 'Darkens the edges to pull the eye to the center' : 'Brightens the edges for an airy frame');
  if (r.grain > 0) add('Effects', 'Grain', String(r.grain), 'Adds film-like texture, strongest in the midtones');
  return out;
}

export function summarize(r: Recipe, n = 3): string {
  const items = explain(r).slice(0, n).map((x) => `${x.name} ${x.value}`);
  return items.length ? items.join(' · ') : 'No changes';
}
