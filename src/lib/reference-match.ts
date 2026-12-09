import type { Pixels } from './analysis';
import { evalCurve, isIdentity, type Curve, type CurvePoint } from './engine/curves';
import type { Recipe } from './recipe/recipe';

const channels = ['r', 'g', 'b'] as const;
const percentiles = [.03, .1, .25, .5, .75, .9, .97];
const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));

function channelDistributions({ data }: Pixels) {
  const histograms = channels.map(() => new Uint32Array(256));
  let count = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    histograms[0][data[i]]++;
    histograms[1][data[i + 1]]++;
    histograms[2][data[i + 2]]++;
    count++;
  }
  if (!count) throw new Error('Choose photos with visible pixels.');
  return histograms.map((histogram) => {
    let seen = 0;
    let index = 0;
    return percentiles.map((fraction) => {
      const rank = Math.max(1, Math.ceil(count * fraction));
      while (seen + histogram[index] < rank && index < 255) seen += histogram[index++];
      return index / 255;
    });
  });
}

function transferCurve(source: number[], reference: number[]): Curve {
  const centers: CurvePoint[] = [];
  let start = 0;
  while (start < source.length) {
    let end = start + 1;
    while (end < source.length && source[end] === source[start]) end++;
    const x = source[start];
    const average = reference.slice(start, end).reduce((sum, value) => sum + value, 0) / (end - start);
    // Leave a quarter of the source contrast intact and bound shifts for very different scenes.
    const y = x + clamp((average - x) * .75, -.32, .32);
    centers.push([x, clamp(y)]);
    start = end;
  }
  const [first, last] = [centers[0], centers[centers.length - 1]];
  if (first[0] > 0) centers.unshift([0, clamp(first[1] - first[0])]);
  if (last[0] < 1) centers.push([1, clamp(last[1] + (1 - last[0]))]);
  return centers;
}

/**
 * Fit editable RGB point curves from broad percentile differences between two photos.
 * The change splits into a part shared by all channels (light) and the rest (color),
 * so tone and color can be matched by different amounts.
 */
export function buildReferenceMatch(original: Pixels, reference: Pixels, recipe: Recipe) {
  const source = channelDistributions(original);
  const target = channelDistributions(reference);
  const changed = channels.some((_, index) => source[index].some((value, point) => value !== target[index][point]));
  const transfers = channels.map((_, index) => evalCurve(transferCurve(source[index], target[index])));
  const points = new Set<number>([0, 1]);
  for (const channel of channels) for (const [x] of recipe.curves[channel]) points.add(x);
  if (channels.every((channel) => isIdentity(recipe.curves[channel]))) {
    for (let index = 0; index < 3; index++) for (const [x] of transferCurve(source[index], target[index])) points.add(x);
  }
  for (let i = 1; i < 17 && points.size < 32; i++) points.add(i / 17);
  const xs = [...points].sort((a, b) => a - b);
  const samples = xs.map((x) => {
    const base = channels.map((channel) => clamp(evalCurve(recipe.curves[channel])(x)));
    const delta = base.map((value, index) => clamp(transfers[index](value)) - value);
    const common = (delta[0] + delta[1] + delta[2]) / 3;
    return { x, base, delta, common };
  });

  function atMix(light: number, color: number): Recipe {
    const l = clamp(light / 100), c = clamp(color / 100);
    if ((!l && !c) || !changed) return recipe;
    const curves = { ...recipe.curves };
    channels.forEach((channel, index) => {
      curves[channel] = samples.map(({ x, base, delta, common }) => [x, clamp(base[index] + common * l + (delta[index] - common) * c)] as CurvePoint);
    });
    return { ...recipe, curves };
  }

  return {
    changed,
    atStrength(strength: number): Recipe { return atMix(strength, strength); },
    atMix,
  };
}
