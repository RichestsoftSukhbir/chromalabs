import type { Pixels } from './analysis';
import { CONTROLS, type Recipe, type SliderKey } from './recipe/recipe';

export type EditSuggestion = {
  title: string;
  reason: string;
  key: SliderKey;
  value: number;
};

export function getEditSuggestions({ data }: Pixels, recipe: Recipe): EditSuggestion[] {
  const luminance = new Uint32Array(256);
  let count = 0, bright = 0, dark = 0, vivid = 0;

  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 240) continue;
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const y = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    luminance[y]++;
    if (max >= 253) bright++;
    if (max <= 4) dark++;
    if (y >= 48 && y <= 220 && max - min >= 110) vivid++;
    count++;
  }
  if (!count) return [];

  function percentile(fraction: number) {
    let seen = 0;
    for (let i = 0; i < luminance.length; i++) {
      seen += luminance[i];
      if (seen >= count * fraction) return i;
    }
    return 255;
  }

  const low = percentile(0.1), mid = percentile(0.5), high = percentile(0.9);
  const suggestions: EditSuggestion[] = [];

  function suggest(key: SliderKey, step: number, title: string, reason: string) {
    const { min, max, digits = 0 } = CONTROLS[key];
    const value = Number(Math.max(min, Math.min(max, recipe[key] + step)).toFixed(digits));
    if (value !== recipe[key]) suggestions.push({ title, reason, key, value });
  }

  if (bright / count >= 0.035 && high >= 160) {
    suggest('highlights', -20, 'Soften bright areas', 'Several bright areas are near the output limit. Lower Highlights to soften their transition. Detail already clipped in the original may still be missing.');
  }
  if (dark / count > 0.08 && mid < 122 && high - low > 55) {
    suggest('shadows', 18, 'Open up the shadows', 'A portion of the image is close to black. Lift Shadows to see whether more detail helps the subject.');
  } else if (mid < 82 && high < 190 && bright / count < 0.01) {
    suggest('exposure', 0.35, 'Try brighter midtones', 'Most tones sit toward the dark end with room in the highlights. Try a small exposure lift and compare.');
  } else if (mid > 186 && low > 80 && bright / count < 0.035) {
    suggest('exposure', -0.25, 'Try darker midtones', 'Most tones sit toward the bright end. A small exposure reduction can give the image more depth.');
  }

  if (low > 32 && high < 224 && high - low < 105 && mid >= 82 && mid <= 186) {
    suggest('contrast', 12, 'Separate light and dark', 'Most tones are clustered together. A little contrast can add separation if the soft look feels too flat.');
  }

  if (recipe.profile !== 'monochrome' && vivid / count > 0.22) {
    suggest('saturation', -10, 'Ease strong color', 'Highly saturated colors cover a large part of the frame. Reduce Saturation slightly if those colors pull attention from the subject.');
  }

  return suggestions;
}
