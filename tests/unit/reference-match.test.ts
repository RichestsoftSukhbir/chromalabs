import { expect, it } from 'vitest';
import { buildCurveLUT } from '@/lib/engine/curves';
import { defaultRecipe, normalize } from '@/lib/recipe/recipe';
import { buildReferenceMatch } from '@/lib/reference-match';

function pixels(rows: number[][]) {
  return { width: rows.length, height: 1, data: new Uint8Array(rows.flat()) };
}

it('moves the rendered channels toward the reference as strength increases', () => {
  const values = [30, 65, 100, 130, 170, 210];
  const original = pixels(values.map((value) => [value, value, value, 255]));
  const reference = pixels(values.map((value) => [value + 28, value + 12, value - 8, 255]));
  const recipe = defaultRecipe();
  const match = buildReferenceMatch(original, reference, recipe);

  function colorError(strength: number) {
    const lut = buildCurveLUT(match.atStrength(strength).curves);
    return values.reduce((sum, value, index) => sum + [0, 1, 2].reduce((error, channel) =>
      error + Math.abs(lut[value * 4 + channel] - reference.data[index * 4 + channel]), 0), 0);
  }

  expect(match.changed).toBe(true);
  expect(match.atStrength(0)).toBe(recipe);
  expect(colorError(50)).toBeLessThan(colorError(0));
  expect(colorError(100)).toBeLessThan(colorError(50));
});

it('ignores transparent pixels and leaves identical visible colors unchanged', () => {
  const original = pixels([[19, 40, 91, 255], [120, 150, 180, 255]]);
  const reference = pixels([[19, 40, 91, 255], [255, 0, 255, 0], [120, 150, 180, 255]]);
  const recipe = defaultRecipe();
  const match = buildReferenceMatch(original, reference, recipe);
  expect(match.changed).toBe(false);
  expect(match.atStrength(100)).toBe(recipe);
  expect(() => buildReferenceMatch(original, pixels([[34, 12, 9, 0]]), recipe)).toThrow('visible pixels');
});

it('produces a saveable edit for flat photos and keeps existing adjustments', () => {
  const original = pixels([[128, 128, 128, 255]]);
  const reference = pixels([[40, 150, 198, 255]]);
  const recipe = defaultRecipe();
  recipe.curves.rgb = [[0, 0], [0.5, 0.55], [1, 1]];
  const graded = buildReferenceMatch(original, reference, recipe).atStrength(100);
  const { curves, ...adjustments } = graded;

  expect(adjustments).toEqual(Object.fromEntries(Object.entries(recipe).filter(([name]) => name !== 'curves')));
  expect(curves.rgb).toBe(recipe.curves.rgb);
  expect(normalize(graded).curves).toEqual(curves);
});
