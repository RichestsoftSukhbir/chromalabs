// Hands-on practice tasks. Each runs in the real editor on an unedited RAW sample:
// a problem may be baked into the photo, a target recipe defines the reference, and goals are
// checked against measurements of the learner's actual render.

import type { DeepPartialRecipe, Recipe } from '@/lib/recipe/recipe';
import type { CompareResult, ImageStats } from '@/lib/color/metrics';
import type { Restriction } from '@/store/editor';
import { STARTER_PRESETS } from '@/lib/recipe/presets';
import { isIdentity } from '@/lib/engine/curves';

export type Measures = {
  deltaE: CompareResult;
  stats: ImageStats;
  targetStats: ImageStats;
  /** mean chroma (Lab) of the areas that are grey in the reference — 0 is perfectly neutral */
  neutralChroma: number;
  /** the same measurement on the reference itself */
  targetNeutralChroma: number;
  recipe: Recipe;
};

export type Goal = { label: string; test: (m: Measures) => boolean };

export type Activity = {
  id: string;
  kind: 'lesson' | 'exercise';
  level: number;
  title: string;
  summary: string;
  minutes: number;
  scene: string;
  /** baked into the starting image; the learner has to undo or work around it */
  problem?: DeepPartialRecipe;
  /** applied to the clean photo to produce the reference */
  target: DeepPartialRecipe;
  /** a recipe that solves the task on the starting image; revealed after submitting */
  solution: DeepPartialRecipe;
  restriction: Restriction;
  instructions: string;
  goals: Goal[];
  hints: string[];
  passDeltaE: number;
  showReference: boolean;
  /** when the problem destroys data (clipping), the reference is the best recovery from the damaged photo */
  referenceFromSolution?: boolean;
};

const preset = (id: string) => STARTER_PRESETS.find((p) => p.id === id)!.recipe;

const neutralGoal: Goal = { label: 'Grey areas within chroma 2 of the reference', test: (m) => m.neutralChroma <= m.targetNeutralChroma + 2 };
const matchGoal = (de: number): Goal => ({ label: `Match the reference within ΔE ${de}`, test: (m) => m.deltaE.mean <= de });
const brightnessGoal: Goal = { label: 'Average brightness within 4 L* of the reference', test: (m) => Math.abs(m.stats.meanL - m.targetStats.meanL) <= 4 };
const curvesUsed = (m: Measures) => !isIdentity(m.recipe.curves.rgb) || !isIdentity(m.recipe.curves.r) || !isIdentity(m.recipe.curves.g) || !isIdentity(m.recipe.curves.b);

const radial = (adjust: Record<string, number>, invert = true) => ({
  masks: [{ id: 'ref-radial', name: 'Radial 1', kind: 'radial', visible: true, invert, opacity: 100, radial: { cx: 0.5, cy: 0.42, rx: 0.22, ry: 0.3, angle: 0, feather: 70 }, adjust }],
});
const spotlight = radial({ exposure: -0.9, saturation: -20 });

export const LEVELS = [
  { level: 1, title: 'Fundamentals', note: 'Light, the histogram and color temperature' },
  { level: 2, title: 'Correction', note: 'Clipping, recovery and neutral color' },
  { level: 3, title: 'Advanced tools', note: 'Tone curves, the color mixer and masks' },
  { level: 4, title: 'Creative grading', note: 'Split toning and film looks' },
  { level: 5, title: 'From edit to delivery', note: 'Detail, series color and final review' },
];

export const LESSONS: Activity[] = [
  {
    id: 'reading-the-histogram', kind: 'lesson', level: 1, minutes: 5, scene: 'tree-clouds',
    title: 'Fix a dark photo',
    summary: 'Use Exposure and the histogram to bring an underexposed photo back.',
    problem: { exposure: -1.4 }, target: {}, solution: { exposure: 1.4 },
    restriction: { sections: ['basic'], keys: ['exposure', 'contrast', 'whites', 'blacks'] },
    instructions: 'This photo came out about one and a half stops too dark. Raise Exposure until the histogram fills out and the clouds look bright but not blown.',
    goals: [brightnessGoal, { label: 'No more clipped white than the reference', test: (m) => m.stats.clipHi <= m.targetStats.clipHi + 0.005 }, matchGoal(5)],
    hints: ['Drag Exposure to the right and watch the histogram slide across.', 'About +1.4 EV gets you there.'],
    passDeltaE: 5, showReference: false,
  },
  {
    id: 'colour-temperature', kind: 'lesson', level: 1, minutes: 6, scene: 'city-rooftops',
    title: 'Remove a color cast',
    summary: 'Use Temp, Tint and the eyedropper to make greys grey again.',
    problem: { temp: 45, tint: -25 }, target: {}, solution: { temp: -45, tint: 33 },
    restriction: { sections: ['basic'], keys: ['temp', 'tint'] },
    instructions: 'A warm, green cast sits over the city. Concrete roofs and the overcast sky should look neutral grey.',
    goals: [neutralGoal, matchGoal(4)],
    hints: ['Click the eyedropper next to White balance, then click a grey roof.', 'Or by hand: cool the Temp first, then move Tint toward magenta.'],
    passDeltaE: 4, showReference: false,
  },
  {
    id: 'highlights-and-shadows', kind: 'lesson', level: 2, minutes: 7, scene: 'red-rocks',
    title: 'Rescue the sky and the shadows',
    summary: 'Pull detail back from a bright sky and open dark areas without flattening the photo.',
    problem: { exposure: 0.9, contrast: 35 }, target: {}, solution: { exposure: -0.6, contrast: -30, highlights: -60, shadows: 35, whites: -10 },
    referenceFromSolution: true,
    restriction: { sections: ['basic'], keys: ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks'] },
    instructions: 'The sky has gone white and the bushes too dark. Recover both ends while keeping the rocks glowing.',
    goals: [
      { label: 'Less than 0.5% of pixels clipped to white', test: (m) => m.stats.clipHi < 0.005 },
      { label: 'Less than 0.5% clipped to black', test: (m) => m.stats.clipLo < 0.005 },
      matchGoal(6),
    ],
    hints: ['Lower Exposure a little first, then pull Highlights strongly down.', 'Contrast was pushed up; easing it off restores the middle.'],
    passDeltaE: 6, showReference: true,
  },
  {
    id: 'neutral-colour', kind: 'lesson', level: 2, minutes: 6, scene: 'street-cyclist',
    title: 'Neutral color in the street',
    summary: 'Use the grey asphalt to correct a cool, magenta cast.',
    problem: { temp: -30, tint: 35 }, target: {}, solution: { temp: 30, tint: -26 },
    restriction: { sections: ['basic'], keys: ['temp', 'tint', 'exposure', 'vibrance', 'saturation'] },
    instructions: 'The street has picked up a cool, magenta cast. The road and pavement should read as plain grey, and the bus should look properly yellow.',
    goals: [neutralGoal, matchGoal(4)],
    hints: ['Use the eyedropper on the grey road.', 'Watch the bus: if it turns orange, the Temp has gone too far.'],
    passDeltaE: 4, showReference: false,
  },
  {
    id: 'tone-curve-contrast', kind: 'lesson', level: 3, minutes: 8, scene: 'aerial-lake',
    title: 'Contrast with the tone curve',
    summary: 'Shape contrast precisely with an S-curve, using only the curve.',
    problem: { curves: { rgb: [[0, 0.12], [0.25, 0.33], [0.75, 0.67], [1, 0.9]] } }, target: {},
    solution: { curves: { rgb: [[0.12, 0], [0.33, 0.25], [0.67, 0.75], [0.9, 1]] } },
    restriction: { sections: ['curves'] },
    instructions: 'This aerial photo is flat: grey blacks, dull whites. Using only the RGB curve, restore its contrast to match the reference.',
    goals: [
      { label: 'Shape at least one curve', test: curvesUsed },
      { label: 'Tonal spread within 8 L* of the reference', test: (m) => Math.abs((m.stats.p95L - m.stats.p5L) - (m.targetStats.p95L - m.targetStats.p5L)) <= 8 },
      matchGoal(6),
    ],
    hints: ['Drag the bottom-left point to the right and the top-right point to the left.', 'Then pull the quarter-tones down and push the three-quarter tones up for an S.'],
    passDeltaE: 6, showReference: true,
  },
  {
    id: 'colour-mixer', kind: 'lesson', level: 3, minutes: 8, scene: 'garden-flowers',
    title: 'Make the flowers pop',
    summary: 'Change one family of colors without touching the rest.',
    target: { hsl: [{ h: 0, s: 30, l: 10 }, { h: 0, s: 0, l: 0 }, { h: 0, s: -50, l: -20 }, { h: 0, s: -60, l: -30 }, { h: 0, s: 0, l: 0 }, { h: 0, s: 0, l: 0 }, { h: 0, s: 0, l: 0 }, { h: 0, s: 35, l: 10 }] },
    solution: { hsl: [{ h: 0, s: 30, l: 10 }, { h: 0, s: 0, l: 0 }, { h: 0, s: -50, l: -20 }, { h: 0, s: -60, l: -30 }, { h: 0, s: 0, l: 0 }, { h: 0, s: 0, l: 0 }, { h: 0, s: 0, l: 0 }, { h: 0, s: 35, l: 10 }] },
    restriction: { sections: ['mixer'] },
    instructions: 'Make the pink blooms the star: mute and darken the green and yellow leaves, and make the reds and magentas richer.',
    goals: [{ label: '95% of pixels within ΔE 3 of the reference', test: (m) => m.deltaE.p95 <= 3 }, matchGoal(2)],
    hints: ['Leaves are green and yellow: lower both their saturation and luminance.', 'The flowers sit in red and magenta: raise their saturation a little.'],
    passDeltaE: 2, showReference: true,
  },
  {
    id: 'radial-spotlight', kind: 'lesson', level: 3, minutes: 8, scene: 'castle-forest',
    title: 'Spotlight with a radial mask',
    summary: 'Darken everything around the subject so the eye goes straight to it.',
    target: spotlight, solution: spotlight,
    restriction: { sections: [], tools: ['mask'] },
    instructions: 'Open Masks, add a Radial mask around the castle, invert it so it affects the outside, then lower its Exposure and Saturation.',
    goals: [{ label: 'Use a mask', test: (m) => m.recipe.masks.length > 0 }, matchGoal(4)],
    hints: ['Masks is the last tool above the panel. Choose Radial, then drag its centre onto the castle.', 'Press Invert, then set Exposure to about −0.9 and Saturation to about −20.'],
    passDeltaE: 4, showReference: true,
  },
  {
    id: 'split-toning', kind: 'lesson', level: 4, minutes: 7, scene: 'railway-meadow',
    title: 'Split toning with the wheels',
    summary: 'Tint the shadows and highlights in complementary colors for a cinematic look.',
    target: { grading: { shadows: { hue: 195, sat: 45, lum: 0 }, highlights: { hue: 35, sat: 35, lum: 0 }, balance: -10, blend: 60 } },
    solution: { grading: { shadows: { hue: 195, sat: 45, lum: 0 }, highlights: { hue: 35, sat: 35, lum: 0 }, balance: -10, blend: 60 } },
    restriction: { sections: ['grading'] },
    instructions: 'Grade the shadows toward teal and the highlights toward amber to match the reference.',
    goals: [{ label: 'Use both the Shadows and Highlights wheels', test: (m) => m.recipe.grading.shadows.sat > 10 && m.recipe.grading.highlights.sat > 10 }, matchGoal(4)],
    hints: ['Drag the Shadows wheel toward cyan, a little below the left edge.', 'Highlights go toward orange, below the right edge, with less amount than the shadows.'],
    passDeltaE: 4, showReference: true,
  },
  {
    id: 'film-fade', kind: 'lesson', level: 4, minutes: 8, scene: 'mossy-waterfall',
    title: 'A faded film look',
    summary: 'Lift the blacks, soften the whites and mute color, the building blocks of analog looks.',
    target: { saturation: -18, curves: { rgb: [[0, 0.1], [0.5, 0.52], [1, 0.92]] }, grading: { highlights: { hue: 45, sat: 18, lum: 0 } } },
    solution: { saturation: -18, curves: { rgb: [[0, 0.1], [0.5, 0.52], [1, 0.92]] }, grading: { highlights: { hue: 45, sat: 18, lum: 0 } } },
    restriction: { sections: ['basic', 'curves', 'grading'], keys: ['saturation', 'vibrance'] },
    instructions: 'Give the waterfall a faded film look: matte blacks, softened whites, gentler color and a warm top end.',
    goals: [{ label: 'Lift the black point with a curve', test: (m) => m.recipe.curves.rgb[0][1] >= 0.05 }, matchGoal(5)],
    hints: ['Drag the bottom-left point of the RGB curve straight up.', 'Bring Saturation down a little, then add a small orange tint to the Highlights wheel.'],
    passDeltaE: 5, showReference: true,
  },
  {
    id: 'working-texture', kind: 'lesson', level: 5, minutes: 10, scene: 'mossy-waterfall',
    title: 'Preserve water and rock detail', summary: 'Match crisp stone and soft moving water.',
    target: { texture: 24, clarity: 10, sharpenAmount: 42, nrLuma: 12 },
    solution: { texture: 24, clarity: 10, sharpenAmount: 42, nrLuma: 12 },
    restriction: { sections: ['basic', 'detail'], keys: ['texture', 'clarity', 'sharpenAmount', 'nrLuma'] },
    instructions: 'Use Texture, Clarity, and Detail to match the reference. Inspect the rock edge and flowing water before submitting.',
    goals: [{ label: 'Increase Texture to bring out the rock', test: ({ recipe }) => recipe.texture >= 10 }, matchGoal(3)],
    hints: ['Texture does most of the work on the stone.', 'Try Texture +24, Clarity +10, Sharpness 42, and Luminance Noise Reduction 12.'],
    passDeltaE: 3, showReference: true,
  },
  {
    id: 'series-grade', kind: 'lesson', level: 5, minutes: 10, scene: 'railway-meadow',
    title: 'Match an editorial anchor frame', summary: 'Match the warm highlights and cool shadows of a consistent grade.',
    target: { exposure: 0.16, highlights: -20, grading: { shadows: { hue: 200, sat: 18 }, highlights: { hue: 39, sat: 21 } } },
    solution: { exposure: 0.16, highlights: -20, grading: { shadows: { hue: 200, sat: 18 }, highlights: { hue: 39, sat: 21 } } },
    restriction: { sections: ['basic', 'grading'], keys: ['exposure', 'highlights'] },
    instructions: 'Match brightness first, then set shadow and highlight colors. Watch the relative temperature of the trees and dry grass.',
    goals: [brightnessGoal, { label: 'Apply color in both shadows and highlights', test: ({ recipe }) => recipe.grading.shadows.sat >= 8 && recipe.grading.highlights.sat >= 8 }, matchGoal(4)],
    hints: ['Cool the shade and warm the grass using independent wheels.', 'Aim for shadow hue 200 and highlight hue 39, with saturation around 20.'],
    passDeltaE: 4, showReference: true,
  },
  {
    id: 'finishing-check', kind: 'lesson', level: 5, minutes: 9, scene: 'tree-clouds',
    title: 'Prepare a highlight-safe final grade', summary: 'Keep cloud texture while retaining dark foliage.',
    target: { exposure: 0.15, highlights: -35, shadows: 20, whites: -14, blacks: -6 },
    solution: { exposure: 0.15, highlights: -35, shadows: 20, whites: -14, blacks: -6 },
    restriction: { sections: ['basic'], keys: ['exposure', 'highlights', 'shadows', 'whites', 'blacks'] },
    instructions: 'Match the reference and check both ends of the histogram. Use the Export button to make a small review copy when finished.',
    goals: [{ label: 'Keep white clipping close to the reference', test: ({ stats, targetStats }) => stats.clipHi <= targetStats.clipHi + 0.005 }, matchGoal(4)],
    hints: ['Start with exposure, then recover the clouds with Highlights and Whites.', 'Try Highlights −35, Shadows +20, and Whites −14.'],
    passDeltaE: 4, showReference: true,
  },
];

export const EXERCISES: Activity[] = [
  {
    id: 'cinematic-travel', kind: 'exercise', level: 4, minutes: 12, scene: 'red-rocks',
    title: 'Cinematic travel grade',
    summary: 'Correct the white balance, recover the highlights, cool the shadows and keep warm highlights.',
    problem: { temp: 30, exposure: 0.5 }, target: preset('cinema'),
    solution: { ...preset('cinema'), temp: -30, tint: 5, exposure: -0.5 },
    restriction: null,
    instructions: 'Correct the warm cast and the overexposure first, then grade toward the reference: teal shadows, warm highlights, balanced contrast.',
    goals: [{ label: 'Less than 0.5% clipped to white', test: (m) => m.stats.clipHi < 0.005 }, matchGoal(5)],
    hints: ['Fix white balance and exposure before any creative grading.', 'The reference uses an S-curve, teal shadows and amber highlights, with greens pulled toward yellow.'],
    passDeltaE: 5, showReference: true,
  },
  {
    id: 'fix-this-photo', kind: 'exercise', level: 2, minutes: 8, scene: 'street-cyclist',
    title: 'Fix this photo',
    summary: 'Dark, cold and washed out. Bring the street back to a natural rendering.',
    problem: { exposure: -0.8, temp: -35, saturation: -35 }, target: {},
    solution: { exposure: 0.8, temp: 35, tint: 7, saturation: 54 },
    restriction: null,
    instructions: 'Three things are wrong with this photo. Find them and correct each one.',
    goals: [brightnessGoal, neutralGoal, matchGoal(4)],
    hints: ['Check the histogram, the grey road, and how vivid the yellow bus looks.', 'Exposure, Temp and Saturation each need about the opposite of what was done.'],
    passDeltaE: 4, showReference: true,
  },
  {
    id: 'lift-the-fog', kind: 'exercise', level: 2, minutes: 8, scene: 'foggy-field',
    title: 'Lift the fog',
    summary: 'Use Dehaze, contrast and color to give a grey, foggy morning some depth.',
    target: { dehaze: 45, contrast: 15, blacks: -15, vibrance: 20, temp: -8 },
    solution: { dehaze: 45, contrast: 15, blacks: -15, vibrance: 20, temp: -8 },
    restriction: null,
    instructions: 'Match the reference: cut through the haze so the trees and furrows have depth, without making the sky muddy.',
    goals: [{ label: 'Use Dehaze', test: (m) => m.recipe.dehaze > 15 }, matchGoal(4)],
    hints: ['Dehaze is in Light and color, under Presence.', 'Deepen the Blacks and add a little Vibrance once the haze is gone.'],
    passDeltaE: 4, showReference: true,
  },
  {
    id: 'golden-hour-match', kind: 'exercise', level: 3, minutes: 10, scene: 'tree-clouds',
    title: 'Golden hour match',
    summary: 'Recreate a warm evening grade from the reference alone.',
    target: preset('golden-hour'), solution: preset('golden-hour'),
    restriction: null,
    instructions: 'Rebuild this warm evening grade from the reference alone. Any tool is allowed.',
    goals: [matchGoal(4)],
    hints: ['Start with warmth: Temp and a little Tint.', 'The highlights carry extra amber from the grading wheels.'],
    passDeltaE: 4, showReference: true,
  },
  {
    id: 'noir-match', kind: 'exercise', level: 3, minutes: 10, scene: 'city-rooftops',
    title: 'Noir city',
    summary: 'A high-contrast black and white with deep blacks and a dark frame.',
    target: preset('noir'), solution: preset('noir'),
    restriction: null,
    instructions: 'Convert to black and white and match the reference’s contrast and vignette.',
    goals: [{ label: 'Remove all color', test: (m) => m.recipe.saturation <= -95 || m.recipe.profile === 'monochrome' }, matchGoal(5)],
    hints: ['Saturation all the way down is the starting point.', 'Deep Blacks, brighter Whites and a strong negative Vignette finish it.'],
    passDeltaE: 5, showReference: true,
  },
  {
    id: 'moody-forest', kind: 'exercise', level: 4, minutes: 12, scene: 'mossy-waterfall',
    title: 'Moody waterfall',
    summary: 'Dense shadows, muted greens and a cool cast, while keeping the water bright.',
    target: preset('moody'), solution: preset('moody'),
    restriction: null,
    instructions: 'Match the reference. Notice how the greens and yellows are muted and darkened while the falling water keeps its brightness.',
    goals: [matchGoal(5)],
    hints: ['Lower Exposure slightly, pull Highlights down and add Contrast.', 'In the color mixer, greens and yellows lose saturation and luminance.'],
    passDeltaE: 5, showReference: true,
  },
];

export const ALL_ACTIVITIES = [...LESSONS, ...EXERCISES];
export const getActivity = (id: string) => ALL_ACTIVITIES.find((a) => a.id === id);
export const nextLesson = (id: string) => { const i = LESSONS.findIndex((l) => l.id === id); return i >= 0 ? LESSONS[i + 1] : undefined; };

export function scoreFromDeltaE(de: number) {
  return Math.round(Math.max(0, Math.min(100, 100 - Math.max(0, de - 1) * 9)));
}
