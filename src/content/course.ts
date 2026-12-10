// The Academy path. Each unit is short and runs in four steps:
// learn (bite-size cards) → quiz (quick checks) → practice (a real task in the editor) → assignment (your own photo).

import type { DeepPartialRecipe } from '@/lib/recipe/recipe';
import type { IconName } from '@/components/ui/Icon';
import { DEPTH, WORKFLOW } from './course-depth';
import { STARTER_PRESETS } from '@/lib/recipe/presets';

export type Visual =
  | { kind: 'beforeAfter'; scene: string; recipe: DeepPartialRecipe; caption: string }
  | { kind: 'sim'; sim: 'histogram' | 'temperature' | 'curve' | 'hsl' | 'wheels' };

export type Card = { title: string; body: string; visual?: Visual; tip?: string };
export type Question = { q: string; options: string[]; answer: number; why: string; visual?: Visual };

/** Checks that run on the learner's own photo. Automatic ones are measured; self ones are ticked by the learner. */
export type AssignmentCheck =
  | { kind: 'changed'; label: string; keys: string[]; min?: number }
  | { kind: 'clip'; label: string; maxHi: number; maxLo: number }
  | { kind: 'spread'; label: string; min: number }
  | { kind: 'neutral'; label: string; max: number }
  | { kind: 'masks'; label: string }
  | { kind: 'self'; label: string };

export type Unit = {
  id: string;
  title: string;
  tagline: string;
  icon: IconName;
  practice: string;
  learn: Card[];
  quiz: Question[];
  assignment: { brief: string; checks: AssignmentCheck[]; tips: string[] };
};

export type Section = { title: string; note: string; units: Unit[] };

const p = (id: string) => STARTER_PRESETS.find((x) => x.id === id)!.recipe;

export const XP = { card: 5, quizCorrect: 10, practice: 40, assignment: 60 } as const;

const CORE: Section[] = [
  {
    title: 'Fundamentals',
    note: 'Light and color, the two things every edit is made of',
    units: [
      {
        id: 'exposure', title: 'Light and exposure', tagline: 'Make a photo brighter or darker the right way', icon: 'sun',
        practice: 'reading-the-histogram',
        learn: [
          { title: 'Editing starts with light', body: 'Before any style, a photo needs the right brightness. Too dark and detail hides in shadow; too bright and the sky turns to blank white.',
            visual: { kind: 'beforeAfter', scene: 'castle-forest', recipe: { exposure: 0.9, shadows: 40, highlights: -20 }, caption: 'Straight from the camera on the left, light corrected on the right' } },
          { title: 'Exposure moves everything', body: 'The Exposure slider brightens or darkens every tone by the same amount. One “stop” doubles or halves the light.', tip: 'Fix exposure first. Everything else depends on it.' },
          { title: 'Meet the histogram', body: 'The histogram is a chart of brightness: dark pixels on the left, bright on the right. Drag the slider and watch the whole shape slide.', visual: { kind: 'sim', sim: 'histogram' } },
          { title: 'Watch the walls', body: 'If the shape piles up against the right wall, those pixels are pure white with no detail left. Against the left wall, pure black. A little is fine; a lot is lost detail.' },
        ],
        quiz: [
          { q: 'A photo looks too dark everywhere. Which slider do you reach for first?', options: ['Saturation', 'Exposure', 'Vignette', 'Tint'], answer: 1, why: 'Exposure raises every tone together. Fix overall brightness before anything else.' },
          { q: 'The histogram is pressed hard against its right edge. What does that mean?', options: ['The photo is too dark', 'Parts of the photo are pure white with no detail', 'The colors are too warm', 'The photo is blurry'], answer: 1, why: 'The right edge is pure white. Pixels piled there have lost their detail, which is called clipping.' },
          { q: 'Raising Exposure by one stop does what to the light?', options: ['Adds 10%', 'Doubles it', 'Halves it', 'Only brightens the shadows'], answer: 1, why: 'One stop is a doubling of light. Minus one stop halves it.' },
        ],
        assignment: {
          brief: 'Open one of your own photos that came out too dark or too bright, and fix its exposure.',
          checks: [
            { kind: 'changed', label: 'Adjust Exposure', keys: ['exposure'] },
            { kind: 'clip', label: 'Less than 2% of the photo clipped to pure white or black', maxHi: 0.02, maxLo: 0.02 },
            { kind: 'self', label: 'The main subject is clearly visible' },
          ],
          tips: ['Indoor and evening photos are often too dark: great candidates.', 'Glance at the histogram while you drag.'],
        },
      },
      {
        id: 'white-balance', title: 'White balance', tagline: 'Remove color casts so whites look white', icon: 'drop',
        practice: 'colour-temperature',
        learn: [
          { title: 'Light has a color', body: 'Candlelight is orange, shade is blue, office lights can be green. Cameras often get this wrong, which leaves a color cast over everything.',
            visual: { kind: 'beforeAfter', scene: 'foggy-field', recipe: { temp: 14, tint: -28 }, caption: 'A purple cast straight from the camera (left), neutralised (right)' } },
          { title: 'Two sliders fix it', body: 'Temp goes from blue to amber. Tint goes from green to magenta. Together they can neutralise almost any cast.', visual: { kind: 'sim', sim: 'temperature' } },
          { title: 'Find something grey', body: 'Roads, concrete, clouds, white walls and grey shirts have no color of their own. Click one with the eyedropper and ChromaLab sets both sliders for you.', tip: 'Shortcut: press W for the eyedropper.' },
          { title: 'Correct, then create', body: 'Neutral first, then warm it up or cool it down on purpose if you want a mood. A deliberate warm look is different from an accidental cast.' },
        ],
        quiz: [
          { q: 'A photo taken under candles looks very orange. Which way do you move Temp?', options: ['Toward amber (right)', 'Toward blue (left)', 'Leave it, Tint fixes it', 'Raise Exposure'], answer: 1, why: 'Moving Temp toward blue cancels the orange cast.' },
          { q: 'What is the best thing to click with the white balance eyedropper?', options: ['A bright red jacket', 'A grey road or white wall', 'The sky at sunset', 'A green leaf'], answer: 1, why: 'The eyedropper assumes what you click should be neutral grey, so pick something with no color of its own.' },
          { q: 'Which slider removes a green cast from fluorescent lights?', options: ['Tint, toward magenta', 'Temp, toward amber', 'Saturation, down', 'Vibrance, up'], answer: 0, why: 'Tint is the green-magenta axis. Push toward magenta to cancel green.' },
        ],
        assignment: {
          brief: 'Pick one of your photos taken under indoor light, shade or at sunset, and make the whites and greys neutral.',
          checks: [
            { kind: 'changed', label: 'Adjust Temp or Tint', keys: ['temp', 'tint'] },
            { kind: 'neutral', label: 'Grey and white areas are close to neutral', max: 6 },
            { kind: 'self', label: 'Skin or familiar objects look natural' },
          ],
          tips: ['Try the eyedropper on something you know is white or grey.'],
        },
      },
    ],
  },
  {
    title: 'Correction',
    note: 'Recover detail and get color right',
    units: [
      {
        id: 'highlights-shadows', title: 'Highlights and shadows', tagline: 'Recover a bright sky and open dark areas', icon: 'gauge',
        practice: 'highlights-and-shadows',
        learn: [
          { title: 'Two ends of the light', body: 'Highlights controls the bright parts, Shadows the dark parts. Unlike Exposure, each leaves the rest of the photo mostly alone.',
            visual: { kind: 'beforeAfter', scene: 'red-rocks', recipe: { highlights: -60, shadows: 55, whites: 10, blacks: -10 }, caption: 'Highlights down and Shadows up: more detail in the sky and the bushes' } },
          { title: 'Pull highlights down', body: 'A bright sky with no clouds visible? Drag Highlights left. Detail that was there comes back.' },
          { title: 'Lift shadows up', body: 'Faces in shade or dark trees? Drag Shadows right. Go gently, because too much looks flat and fake.', tip: 'Use Whites and Blacks to set the very ends after.' },
          { title: 'Contrast ties it together', body: 'Contrast pushes darks darker and lights lighter. After recovering highlights and shadows, a little contrast keeps the photo from looking grey.' },
        ],
        quiz: [
          { q: 'The sky is white and featureless. Which slider helps most?', options: ['Shadows, up', 'Highlights, down', 'Vibrance, up', 'Grain, up'], answer: 1, why: 'Highlights compresses the brightest tones and brings sky detail back.' },
          { q: 'You lifted Shadows a lot and the photo now looks flat. What helps?', options: ['A little Contrast', 'More Shadows', 'Lower Saturation', 'Add Vignette'], answer: 0, why: 'Recovery flattens tones. Contrast puts some punch back.' },
          { q: 'Which pair sets the very darkest and very brightest points?', options: ['Temp and Tint', 'Whites and Blacks', 'Texture and Clarity', 'Hue and Saturation'], answer: 1, why: 'Whites and Blacks move the ends of the histogram.' },
        ],
        assignment: {
          brief: 'Find a photo with a bright sky or window and dark areas, and recover detail at both ends.',
          checks: [
            { kind: 'changed', label: 'Use Highlights and Shadows', keys: ['highlights', 'shadows'] },
            { kind: 'clip', label: 'Less than 1% clipped to pure white or black', maxHi: 0.01, maxLo: 0.01 },
            { kind: 'self', label: 'It still looks natural, not flat or grey' },
          ],
          tips: ['Backlit portraits and landscapes with sky are perfect for this.'],
        },
      },
      {
        id: 'neutral-colour', title: 'Natural color', tagline: 'Saturation, vibrance and neutral greys', icon: 'palette',
        practice: 'neutral-colour',
        learn: [
          { title: 'Vibrance before saturation', body: 'Saturation boosts every color equally, which quickly makes skin look orange. Vibrance boosts the dull colors most and protects skin.',
            visual: { kind: 'beforeAfter', scene: 'street-cyclist', recipe: { vibrance: 35, temp: 5, contrast: 10 }, caption: 'Vibrance +35: the bus and bike come alive, the road stays grey' } },
          { title: 'Greys are your guide', body: 'If a road, wall or cloud looks tinted, the whole photo is. Fix white balance until the greys look grey, then judge the colors.' },
          { title: 'Less is more', body: 'Beginners often over-saturate. A good test: look away for 10 seconds, then look back. If it feels loud, pull it back.', tip: 'Press \\ to flick to the original and compare.' },
        ],
        quiz: [
          { q: 'Which slider is gentler on skin tones?', options: ['Saturation', 'Vibrance', 'Exposure', 'Grain'], answer: 1, why: 'Vibrance protects skin and boosts muted colors more than strong ones.' },
          { q: 'The road in your photo looks blue. What is probably off?', options: ['Exposure', 'White balance', 'Sharpening', 'Crop'], answer: 1, why: 'A tinted grey means a color cast; fix white balance.' },
        ],
        assignment: {
          brief: 'Take a street or everyday photo and make the colors rich but believable.',
          checks: [
            { kind: 'changed', label: 'Use Vibrance or Saturation', keys: ['vibrance', 'saturation'] },
            { kind: 'neutral', label: 'Greys stay neutral', max: 7 },
            { kind: 'self', label: 'Skin and familiar objects look real, not neon' },
          ],
          tips: ['Toggle the before and after with Y to keep yourself honest.'],
        },
      },
    ],
  },
  {
    title: 'Advanced tools',
    note: 'Precise control over tone, color and parts of the photo',
    units: [
      {
        id: 'tone-curve', title: 'The tone curve', tagline: 'Shape contrast exactly how you want', icon: 'curve',
        practice: 'tone-curve-contrast',
        learn: [
          { title: 'A graph of input and output', body: 'The tone curve maps each brightness to a new one. Left is dark, right is bright. A straight diagonal line changes nothing.' },
          { title: 'The S-curve', body: 'Pull the lower part down and the upper part up: darks get darker, lights get lighter. That gentle S is the classic contrast boost.', visual: { kind: 'sim', sim: 'curve' } },
          { title: 'Matte and faded looks', body: 'Lift the bottom-left point straight up and the blacks turn soft grey, the look of old film.',
            visual: { kind: 'beforeAfter', scene: 'aerial-lake', recipe: { curves: { rgb: [[0, 0], [0.25, 0.18], [0.75, 0.84], [1, 1]] }, vibrance: 15 }, caption: 'A gentle S-curve gives the flat aerial photo depth' } },
        ],
        quiz: [
          { q: 'What does an S-shaped curve do?', options: ['Adds contrast', 'Removes color', 'Blurs the photo', 'Rotates the photo'], answer: 0, why: 'Steeper in the middle means more contrast in the midtones.' },
          { q: 'You lift the bottom-left point of the curve. The blacks become…', options: ['Deeper', 'Faded grey', 'Blue', 'Sharper'], answer: 1, why: 'Nothing can be darker than that lifted point, so blacks look matte.' },
        ],
        assignment: {
          brief: 'Give one of your photos more depth using only the tone curve.',
          checks: [
            { kind: 'changed', label: 'Shape the tone curve', keys: ['curves.rgb', 'curves.r', 'curves.g', 'curves.b', 'pcHighlights', 'pcLights', 'pcDarks', 'pcShadows'] },
            { kind: 'spread', label: 'Tones span a healthy range (deep darks to bright lights)', min: 55 },
            { kind: 'self', label: 'No area looks blocked up or burnt out' },
          ],
          tips: ['Small moves: a curve point moved by a few pixels is often enough.'],
        },
      },
      {
        id: 'colour-mixer', title: 'The color mixer', tagline: 'Change one color without touching the rest', icon: 'mixer',
        practice: 'colour-mixer',
        learn: [
          { title: 'Eight color families', body: 'The mixer splits color into red, orange, yellow, green, aqua, blue, purple and magenta. Each has its own hue, saturation and luminance.' },
          { title: 'Hue, saturation, luminance', body: 'Hue shifts a color toward its neighbour, saturation sets how strong it is, luminance how bright. Greys are never touched.', visual: { kind: 'sim', sim: 'hsl' } },
          { title: 'Make the subject pop', body: 'Muting a busy background color is often better than boosting the subject.',
            visual: { kind: 'beforeAfter', scene: 'garden-flowers', recipe: { hsl: [{ h: 0, s: 30, l: 10 }, { h: 0, s: 0, l: 0 }, { h: 0, s: -50, l: -20 }, { h: 0, s: -60, l: -30 }, { h: 0, s: 0, l: 0 }, { h: 0, s: 0, l: 0 }, { h: 0, s: 0, l: 0 }, { h: 0, s: 35, l: 10 }] }, caption: 'Greens muted and darkened, pinks enriched' } },
        ],
        quiz: [
          { q: 'To make a blue sky deeper without changing anything else, you…', options: ['Lower Blue luminance', 'Lower Exposure', 'Raise Saturation', 'Add Vignette'], answer: 0, why: 'Blue luminance darkens only blue tones.' },
          { q: 'Skin tones mostly live in which band?', options: ['Blue', 'Orange', 'Green', 'Purple'], answer: 1, why: 'Skin is in the orange family, which is why portrait editors watch the orange sliders.' },
        ],
        assignment: {
          brief: 'Make the main color in one of your photos stand out by adjusting the color mixer.',
          checks: [
            { kind: 'changed', label: 'Use the color mixer', keys: ['hsl.red', 'hsl.orange', 'hsl.yellow', 'hsl.green', 'hsl.aqua', 'hsl.blue', 'hsl.purple', 'hsl.magenta'] },
            { kind: 'self', label: 'The subject now stands out from the background' },
          ],
          tips: ['Try lowering the saturation of the background color instead of boosting the subject.'],
        },
      },
      {
        id: 'masks', title: 'Masks', tagline: 'Edit just part of the photo', icon: 'masks',
        practice: 'radial-spotlight',
        learn: [
          { title: 'Edit one area', body: 'Every slider so far changed the whole photo. Masks let you choose where an edit applies: a sky, a face, the edges.',
            visual: { kind: 'beforeAfter', scene: 'castle-forest', recipe: { masks: [{ id: 'm', kind: 'radial', invert: true, radial: { cx: 0.5, cy: 0.42, rx: 0.22, ry: 0.3, angle: 0, feather: 70 }, adjust: { exposure: -0.9, saturation: -20 } }] }, caption: 'A radial mask darkens everything except the castle' } },
          { title: 'Shapes and ranges', body: 'Brush paints an area, Linear fades across (great for skies), Radial makes an oval. Luminance and Color range select by brightness or color.' },
          { title: 'Invert and refine', body: 'Invert flips a mask to the outside. Turn on the overlay (O) to see exactly what is selected in red.', tip: 'Feathered edges look natural; hard edges look edited.' },
        ],
        quiz: [
          { q: 'Which mask is best for darkening only the sky at the top of a landscape?', options: ['Radial', 'Linear gradient', 'Whole image', 'Red-eye'], answer: 1, why: 'A linear gradient fades from the top edge down, matching the sky.' },
          { q: 'You want to darken everything around a face. You add a radial mask on the face, then…', options: ['Invert it', 'Delete it', 'Raise its exposure', 'Add grain'], answer: 0, why: 'Inverting makes the mask affect the outside of the oval.' },
        ],
        assignment: {
          brief: 'Use at least one mask to guide the eye in one of your photos: brighten the subject or darken the edges.',
          checks: [
            { kind: 'masks', label: 'Add at least one mask with an adjustment' },
            { kind: 'self', label: 'The edit blends in without visible edges' },
          ],
          tips: ['A linear mask on the sky with Highlights down is a classic first mask.'],
        },
      },
    ],
  },
  {
    title: 'Creative grading',
    note: 'Turn a correct photo into a mood',
    units: [
      {
        id: 'colour-grading', title: 'Color grading wheels', tagline: 'Teal and orange, and how films get their look', icon: 'grading',
        practice: 'split-toning',
        learn: [
          { title: 'Color by brightness', body: 'The grading wheels tint the shadows, midtones and highlights separately. This is how films get their signature color.',
            visual: { kind: 'beforeAfter', scene: 'railway-meadow', recipe: { grading: { shadows: { hue: 195, sat: 45 }, highlights: { hue: 35, sat: 35 }, balance: -10, blend: 60 } }, caption: 'Teal shadows and warm highlights' } },
          { title: 'Opposites attract', body: 'Colors opposite each other on the wheel, like teal and orange, create separation: warm subjects pop against cool backgrounds.', visual: { kind: 'sim', sim: 'wheels' } },
          { title: 'Small amounts', body: 'Real films use subtle grades. Start with an amount around 15 to 30 and judge with before and after.' },
        ],
        quiz: [
          { q: 'Which pair is the classic cinematic split?', options: ['Teal shadows, orange highlights', 'Green shadows, green highlights', 'Red shadows, red highlights', 'No color at all'], answer: 0, why: 'Teal and orange are opposites, which separates skin from backgrounds.' },
          { q: 'Balance on the grading panel moves…', options: ['Where shadows hand over to highlights', 'The white balance', 'The crop', 'The vignette'], answer: 0, why: 'Balance shifts which tones count as shadows or highlights.' },
        ],
        assignment: {
          brief: 'Give one of your photos a cinematic grade with the color wheels.',
          checks: [
            { kind: 'changed', label: 'Tint at least one tonal range', keys: ['grading.shadows', 'grading.midtones', 'grading.highlights', 'grading.global'] },
            { kind: 'self', label: 'Skin and key colors still look believable' },
          ],
          tips: ['Try cool shadows and warm highlights first.'],
        },
      },
      {
        id: 'film-looks', title: 'Film looks', tagline: 'Faded blacks, grain and vignette', icon: 'aperture',
        practice: 'film-fade',
        learn: [
          { title: 'What makes it look like film', body: 'Faded blacks, softer whites, gentler color, a little grain and a darker frame. Each is one small move.',
            visual: { kind: 'beforeAfter', scene: 'mossy-waterfall', recipe: p('analog'), caption: 'The Analog preset: lifted blacks, warm cast, grain' } },
          { title: 'Presets are recipes', body: 'A preset is just a saved set of slider values. Open the Recipe tab after applying one to see exactly what it changed.', tip: 'Use the preset Amount slider to dial a look back.' },
          { title: 'Make your own', body: 'Once you like a grade, save it as a preset from the Presets tab and use it on your next photos for a consistent style.' },
        ],
        quiz: [
          { q: 'Which change gives matte, faded blacks?', options: ['Lifting the black point of the curve', 'Raising Saturation', 'Lowering Temp', 'Sharpening'], answer: 0, why: 'A lifted black point means nothing in the photo can be fully black.' },
          { q: 'What is a preset?', options: ['A filter you cannot change', 'A saved recipe of slider values', 'A type of RAW file', 'A camera lens'], answer: 1, why: 'Presets are recipes: every value is visible and adjustable.' },
        ],
        assignment: {
          brief: 'Create your own film look on one of your photos and save it as a preset.',
          checks: [
            { kind: 'changed', label: 'Use at least three tools (curve, grain, vignette, grading…)', keys: ['curves.rgb', 'grain', 'vignette', 'grading.shadows', 'grading.highlights', 'saturation', 'pcShadows'], min: 3 },
            { kind: 'self', label: 'I saved it as a preset in the Presets tab' },
          ],
          tips: ['Start from the Analog preset and change it until it feels like yours.'],
        },
      },
    ],
  },
];

export const SECTIONS: Section[] = [...CORE, WORKFLOW].map((section) => ({
  ...section,
  units: section.units.map((unit) => ({ ...unit, learn: [...unit.learn, ...(DEPTH[unit.id] ?? [])] })),
}));

export const UNITS: Unit[] = SECTIONS.flatMap((s) => s.units);
export const getUnit = (id: string) => UNITS.find((u) => u.id === id);
export const unitIndex = (id: string) => UNITS.findIndex((u) => u.id === id);
