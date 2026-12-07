import type { DeepPartialRecipe } from '@/lib/recipe/recipe';

type Lab = {
  id: string;
  scene: string;
  title: string;
  preset: string;
  minutes: number;
  brief: string;
  steps: string[];
  review: string;
  recipe: DeepPartialRecipe;
};

export const LABS: Lab[] = [
  {
    id: 'landscape-depth', scene: 'aerial-lake', title: 'Shape depth in an aerial landscape', preset: 'High Country',
    minutes: 30,
    brief: 'Make the lake the clear subject while keeping the hills and motorway in the same visual world.',
    steps: [
      'Set exposure for the lake and use Highlights to retain the clouds. Pick a patch of pale road and make sure it still looks neutral.',
      'Use a mild S-curve to separate the wooded slopes and low-contrast distance. Compare the shadows in the near hillside and the far one.',
      'Draw a broad radial mask around the lake, invert it, and darken the periphery slightly. Inspect the road crossing the boundary for a visible step.',
      'Add cool shadow color and restrained warm highlights. Reduce blue saturation if the water becomes the brightest color as well as the brightest value.',
    ],
    review: 'At thumbnail size, the lake should register first. At 100 percent, the clouds and road should still show detail and the mask boundary should be hard to spot.',
    recipe: { exposure: 0.25, highlights: -30, shadows: 20, vibrance: 13, curves: { rgb: [[0, 0.015], [0.28, 0.24], [0.72, 0.77], [1, 1]] }, grading: { shadows: { hue: 207, sat: 17 }, highlights: { hue: 48, sat: 16 } } },
  },
  {
    id: 'documentary-palette', scene: 'street-cyclist', title: 'Build a documentary street palette', preset: 'Street Ledger',
    minutes: 35,
    brief: 'Use the bus and bicycle as color cues while keeping the cyclist, asphalt, and storefronts believable.',
    steps: [
      'Use grey asphalt as a starting neutral and inspect other grey surfaces before committing to white balance.',
      'Recover the bus highlights to preserve the differences between painted metal and reflected light. Open shadows until the cyclist separates from the background.',
      'Temporarily exaggerate Yellow in the mixer to map what the band catches, then reduce intensity and give the jacket and street room to read.',
      'Compare the scene in color and monochrome. If the subject only stands out when the bike is blue, restore separation using tone and a soft local adjustment.',
    ],
    review: 'The bus and bicycle should hold distinct hues. Check rim detail, deep fabric shadows, and the grey pavement for color spill.',
    recipe: { contrast: 13, highlights: -26, shadows: 22, temp: 3, tint: 4, saturation: -10, clarity: 8, grading: { shadows: { hue: 216, sat: 11 }, highlights: { hue: 42, sat: 10 } } },
  },
  {
    id: 'print-monochrome', scene: 'city-rooftops', title: 'Prepare a monochrome grade for print', preset: 'Silver Proof',
    minutes: 35,
    brief: 'Develop a tonal study that keeps fine structure in roofs, rails, and cloud edges.',
    steps: [
      'Set a neutral baseline before removing color. Turn the split preview off and identify three regions that need distinct brightness.',
      'Lift dark roof structure with Shadows, then add a curve anchor to protect the middle range while bringing the black point down.',
      'Hold back the brightest clouds. Keep small specular points bright and protect broad patches that give the print a sense of depth.',
      'Check grain and edges at 100 percent. Export a proof at your lab’s requested size and inspect the delivered file next to the full-size view.',
    ],
    review: 'The deepest blacks should anchor the photo while rail lines remain separated. Inspect a small proof or print before applying the grade to a whole series.',
    recipe: { saturation: -100, exposure: 0.32, contrast: 17, highlights: -33, shadows: 27, grain: 17, grainSize: 24, vignette: -11, curves: { rgb: [[0, 0.012], [0.3, 0.27], [0.78, 0.82], [1, 0.985]] } },
  },
];
