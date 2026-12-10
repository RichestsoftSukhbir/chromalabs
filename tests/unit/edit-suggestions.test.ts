import { describe, expect, it } from 'vitest';
import { getEditSuggestions } from '@/lib/edit-suggestions';
import { defaultRecipe } from '@/lib/recipe/recipe';

function greys(...values: number[]) {
  return { data: new Uint8Array(values.flatMap((value) => [value, value, value, 255])), width: values.length, height: 1 };
}

describe('edit coach', () => {
  it('suggests a relative exposure lift on a dark frame with highlight headroom', () => {
    const recipe = { ...defaultRecipe(), exposure: 0.1 };
    const suggestions = getEditSuggestions(greys(25, 45, 60, 75, 120), recipe);
    expect(suggestions).toContainEqual(expect.objectContaining({ key: 'exposure', value: 0.45 }));
    expect(recipe.exposure).toBe(0.1);
  });

  it('handles blown highlights and deep shadows separately without a global exposure lift', () => {
    const suggestions = getEditSuggestions(greys(0, 10, 40, 90, 110, 170, 235, 255), defaultRecipe());
    expect(suggestions.map(({ key }) => key)).toEqual(['highlights', 'shadows']);
  });

  it('offers contrast only for a compressed midtone range and ignores clear pixels', () => {
    expect(getEditSuggestions(greys(90, 100, 120, 140), defaultRecipe()).map(({ key }) => key)).toEqual(['contrast']);
    const clear = { data: new Uint8Array([0, 0, 0, 0, 255, 255, 255, 0]), width: 2, height: 1 };
    expect(getEditSuggestions(clear, defaultRecipe())).toEqual([]);
  });

  it('leaves a balanced frame alone and skips adjustments already at the limit', () => {
    expect(getEditSuggestions(greys(23, 63, 105, 125, 166, 205, 227), defaultRecipe())).toEqual([]);
    expect(getEditSuggestions(greys(21, 40, 58, 73, 120), { ...defaultRecipe(), exposure: 5 })).toEqual([]);
  });
});
