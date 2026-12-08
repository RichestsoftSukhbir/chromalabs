import { describe, expect, it } from 'vitest';
import { buildSmartGrade } from '@/lib/smart-grade';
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
});
