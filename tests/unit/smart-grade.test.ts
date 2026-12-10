import { describe, expect, it } from 'vitest';
import { buildSmartGrade, smartGradeLookPreset } from '@/lib/smart-grade';
import { defaultRecipe } from '@/lib/recipe/recipe';

function pixels(width: number, height: number, color: [number, number, number]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = color[0]; data[i * 4 + 1] = color[1]; data[i * 4 + 2] = color[2]; data[i * 4 + 3] = 255;
  }
  return { data, width, height };
}

describe('Smart Grade', () => {
  it('protects a bright, warm image and reports findings', () => {
    const result = buildSmartGrade(pixels(32, 32, [255, 210, 170]), defaultRecipe(), 'natural');
    expect(result.recipe.highlights).toBeLessThan(0);
    expect(result.recipe.temp).toBeLessThan(0);
    expect(result.findings.length).toBeGreaterThan(0);
    expect(result.confidence).toBeGreaterThan(0);
  });

  it('applies creative intent without exceeding recipe limits', () => {
    const result = buildSmartGrade(pixels(32, 32, [80, 95, 140]), defaultRecipe(), 'cinematic', 150);
    expect(result.recipe.profile).toBe('flat');
    expect(result.recipe.contrast).toBeGreaterThan(0);
    expect(result.recipe.grading.shadows.sat).toBeLessThanOrEqual(100);
    expect(result.recipe.grading.shadows.sat).toBeGreaterThanOrEqual(0);
  });

  it('scales the full grade through 150% and keeps existing adjustments at zero', () => {
    const image = pixels(32, 32, [210, 175, 120]);
    const original = defaultRecipe();
    original.temp = 9;
    original.vignette = -21;
    const at = (amount: number) => buildSmartGrade(image, original, 'cool', amount).recipe;

    expect(at(0)).toBe(original);
    expect(at(50).temp).toBeLessThan(original.temp);
    expect(at(100).temp).toBeLessThan(at(50).temp);
    expect(at(150).temp).toBeLessThan(at(100).temp);
    expect(Math.abs(at(150).exposure)).toBeGreaterThan(Math.abs(at(100).exposure));
    expect(at(150).vignette).toBe(-21);
  });

  it('applies adaptive highlight protection alongside a creative look', () => {
    const image = pixels(32, 32, [255, 210, 170]);
    const original = defaultRecipe();
    original.highlights = -5;
    expect(buildSmartGrade(image, original, 'cinematic').recipe.highlights).toBe(-47);
  });

  it('lets the photographer mix automatic tone, automatic color, and the creative look independently', () => {
    const image = pixels(32, 32, [210, 175, 120]);
    const original = defaultRecipe();
    const at = (tone: number, color: number, look: number) =>
      buildSmartGrade(image, original, 'cool', 100, { tone, color, look }).recipe;

    expect(at(0, 0, 0)).toBe(original);
    expect(at(100, 0, 0).exposure).not.toBe(original.exposure);
    expect(at(100, 0, 0).temp).toBe(original.temp);
    expect(at(0, 100, 0).temp).toBeLessThan(original.temp);
    expect(at(0, 100, 0).exposure).toBe(original.exposure);
    expect(at(0, 0, 100).grading.shadows.sat).toBe(14);
    expect(at(0, 0, 50).grading.shadows.sat).toBe(7);
  });

  it('saves the selected creative strength as a partial preset', () => {
    const preset = smartGradeLookPreset('landscape', 100, 50);
    expect(preset).toMatchObject({ profile: 'landscape', profileAmount: 50, texture: 7 });
    expect(preset.exposure).toBeUndefined();
    expect(preset.crop).toBeUndefined();
    expect(smartGradeLookPreset('landscape', 100, 0)).toEqual({});
  });
});
