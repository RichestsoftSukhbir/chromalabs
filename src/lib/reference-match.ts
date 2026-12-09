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

/** Fit editable RGB point curves from broad percentile differences between two photos. */
export function buildReferenceMatch(original: Pixels, reference: Pixels, recipe: Recipe) {
  const source = channelDistributions(original);
  const target = channelDistributions(reference);
  const maps = channels.flatMap((channel, index) => {
    if (source[index].every((value, point) => value === target[index][point])) return [];
    const transfer = transferCurve(source[index], target[index]);
    const previous = recipe.curves[channel];
    const grade = evalCurve(transfer);
    const at = evalCurve(previous);
    const points = new Set([0, 1, ...previous.map(([x]) => x)]);
    if (isIdentity(previous)) {
      for (const [x] of transfer) points.add(x);
    }
    for (let i = 1; i < 17 && points.size < 32; i++) points.add(i / 17);
    const samples = [...points].sort((a, b) => a - b).map((x) => {
      const base = clamp(at(x));
      return { x, base, target: clamp(grade(base)) };
    });
    return [{ channel, samples }];
  });

  return {
    changed: maps.length > 0,
    atStrength(strength: number): Recipe {
      const amount = clamp(strength / 100);
      if (!amount || !maps.length) return recipe;
      const curves = { ...recipe.curves };
      for (const { channel, samples } of maps) {
        curves[channel] = samples.map(({ x, base, target }) => [x, base + (target - base) * amount]);
      }
      return { ...recipe, curves };
    },
  };
}
