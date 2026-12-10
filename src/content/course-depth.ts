import type { Card, Section } from './course';

export const DEPTH: Record<string, Card[]> = {
  exposure: [
    { title: 'Read the subject before the histogram', body: 'Decide which part of the frame should carry the most detail. A backlit person and a pale sky can produce the same histogram as a correctly exposed landscape. Judge the face or the important surface first, then use the graph to check what you have lost.', tip: 'A low-key photograph can be full of detail even when most pixels sit left of center.' },
    { title: 'Check individual color channels', body: 'A bright red object can lose texture in the red channel before the overall brightness appears clipped. Look for a single channel reaching the right edge. Lower Exposure briefly and inspect the area. If color separation returns, the edit was the cause. If it stays flat, the source may already be clipped.' },
    { title: 'Make an exposure decision in two passes', body: 'First, set overall brightness for the subject. Second, trim the strongest highlights and darkest shadows around that decision. Turn comparison on and ask whether the subject reads faster at the same zoom. If the change only makes the background brighter, bring the overall exposure back and try a local mask later.' },
  ],
  'white-balance': [
    { title: 'Choose a reference you can trust', body: 'Pick a matte neutral surface in the same light as the subject. White paper can reflect blue skylight and a steel object can reflect its surroundings. Sample two or three areas and check how the rest of the scene responds. A target that was actually neutral should give similar results across several pixels.' },
    { title: 'Diagnose mixed illumination', body: 'Window light and a warm lamp can both appear in the same frame. Correct for the light that matters to the subject first, then compare the other region. If it still feels wrong, try a local temperature adjustment with a feathered mask. Sample both regions before and after.' },
    { title: 'Preserve the color of the light', body: 'Neutral balancing sets a baseline. At sunset or under stage lights, some of the source color describes the scene. Correct the stronger cast first, then add back a small amount of warmth or tint and compare with your neutral baseline.' },
  ],
  'highlights-shadows': [
    { title: 'Separate highlight recovery from the white point', body: 'Highlights reshape much of the bright range. Whites steer the upper endpoint. Lower Highlights until subtle detail returns, then raise Whites cautiously if the image looks dull. A reflection of the sun can stay white while a white shirt should retain visible folds.' },
    { title: 'Evaluate noise before opening shadows', body: 'View dark areas at 100 percent before and after lifting them. If chroma speckles or blotches start to describe the texture, reduce the lift. Check the subject at fit-to-screen too. Some noisy detail that matters at 100 percent may be invisible in the final small export.' },
    { title: 'Protect local separation', body: 'Heavy recovery can make a bright sky and distant hills look equally grey. Pull back global recovery until the scene has depth, then mask the sky or foreground to complete the correction. Alternate fit view with a close-up of the horizon to check for halos.' },
  ],
  'neutral-colour': [
    { title: 'Set tone before judging color intensity', body: 'Increased contrast can make the same colors look more saturated. Compare the corrected exposure and contrast first. Make color decisions after the subject has the right brightness, and turn the grade on and off at equal zoom so you can distinguish a tonal change from a color change.' },
    { title: 'Watch the most saturated object', body: 'Find the brightest red, yellow, or blue in the frame. Raise Saturation until the texture in that object starts to flatten, then back off. Try Vibrance at a comparable strength and compare quieter hues alongside the saturated object. The best adjustment keeps meaningful color differences visible.' },
    { title: 'Use neutrals as an anchor', body: 'Identify a pavement, wall, or fabric that should read as neutral. If it takes on a hue as you tune color, revisit white balance or inspect the grading wheels. A neutral anchor gives the eye a reference and helps deliberate color elsewhere in the frame stand out.' },
  ],
  'tone-curve': [
    { title: 'Anchor tones you want to preserve', body: 'Place a point on a tone you want to hold, then adjust a nearby region. On a landscape, hold midtones while lowering a shadow point to add depth. Use as few points as possible, especially when adjacent points begin to create an unusually steep section.' },
    { title: 'Understand slopes and endpoints', body: 'The curve slope determines how separated nearby input tones become. A steep section increases separation and a flat section compresses it. Move the bottom-left output upward for a softer black point, then inspect whether the darkest textures still differ enough to read.' },
    { title: 'Try one channel at a time', body: 'Lift the blue output in dark values and notice cooler shadows. Anchor the upper range to keep bright neutrals steady. Compare with grading wheels when you want broad color by tone. The channel curve is useful when you need precise control over where a shift starts and stops.' },
  ],
  'colour-mixer': [
    { title: 'Identify colors that overlap', body: 'A brick building and a face can share orange hues. Make a strong temporary change to the suspected channel to see what else moves. Undo it and make a smaller correction. If the overlap is strong, use a local adjustment or correct a different neighboring range.' },
    { title: 'Use luminance for noticeable separation', body: 'Flower petals and leaves can be distinct in hue and still read as one mass. Try lowering green luminance slightly to make petals stand out, then inspect the edges and dark foliage. A little brightness separation often does more for the subject than another increase in saturation.' },
    { title: 'Check gradients for banding', body: 'Look at a clear sky or smooth painted wall after a strong hue or luminance shift. Adjacent shades can jump apart or compress together. Ease the selected range and compare with a gentle neighboring adjustment before deciding how far the look can go.' },
  ],
  masks: [
    { title: 'Start with the right mask shape', body: 'Choose a linear gradient when correction changes across an edge such as a horizon. Use a radial gradient to guide attention around a subject. Paint a brush mask for an irregular region. Start bigger and softer, then narrow the footprint so the adjustment reads naturally.' },
    { title: 'Review halos at high zoom', body: 'Exaggerate the adjustment briefly to see the transition, then restore a realistic value. Toggle the overlay and inspect hard edges, especially foliage against sky or a face against a bright background. Increase feathering or move the boundary away from the edge if you find a halo.' },
    { title: 'Stack masks with intent', body: 'Give each mask one task so later changes are easy to diagnose. When masks overlap, toggle them separately and compare the combined result. Reduce opacity or size if two reasonable adjustments combine into an obvious patch.' },
  ],
  'colour-grading': [
    { title: 'Establish a corrected baseline', body: 'Before choosing a palette, balance exposure and remove any cast that does not belong in the scene. Keep an original comparison. Once the grade is on, revisit grey objects and skin to make sure the creative hue is doing the job you intended.' },
    { title: 'Balance color across tonal ranges', body: 'Start with one wheel and a small saturation amount. Place a second hue in a different range, then use Balance to decide which zone dominates. Adjust Blending and watch middle-grey surfaces for unwanted color in the overlap.' },
    { title: 'Build a palette from the scene', body: 'Choose a warm or cool cue already present in the photo and amplify it in one tone range. Support it with a restrained opposite hue elsewhere. Compare the same image with a single-hue version and choose the look that best supports the subject.' },
  ],
  'film-looks': [
    { title: 'Choose a film characteristic to study', body: 'Pick one defining treatment such as compressed highlights, soft blacks, or visible grain. Build it with a curve or effect and compare it against the corrected baseline. Once that characteristic reads clearly, use smaller changes in the other controls to support it.' },
    { title: 'Evaluate grain at the final size', body: 'A studio zoomed out to fit can hide how strong the grain really is. Check smooth areas at 100 percent, then export at your planned dimensions and view the result at its intended size. Fine grain may disappear after downsampling, while coarse grain can obscure detail on a small screen.' },
    { title: 'Make a look that travels', body: 'Save creative settings separately from exposure and white balance decisions tied to the first photo. Try the look on two raw samples with different lighting. Adjust the baseline per image, then evaluate which parts of the look still work on both.' },
  ],
};

export const WORKFLOW: Section = {
  title: 'From edit to delivery',
  note: 'Control texture, build a consistent series, and prepare images for their destination',
  units: [
    {
      id: 'texture-detail', title: 'Texture and detail', tagline: 'Balance sharpening, contrast, and noise at viewing size', icon: 'detail',
      practice: 'working-texture',
      learn: [
        { title: 'Separate detail from contrast', body: 'Sharpening increases contrast around small edges. Texture targets mid-sized details, while Clarity works across broader local transitions. Try them separately on rock and water and track which surfaces change first.' },
        { title: 'Use zoom to find false detail', body: 'At 100 percent, inspect dark stone and smooth water for noise and halos. Zoom back to fit the frame and check whether your change still improves the subject. A technically sharper edge can make the overall photo feel harsher.' },
        { title: 'Balance soft and hard surfaces', body: 'Protect the water from crunchy contrast while retaining the rock layers. Inspect this comparison on the waterfall and the moss before trying the same treatment in Studio.',
          visual: { kind: 'beforeAfter', scene: 'mossy-waterfall', recipe: { texture: 24, clarity: 10, sharpenAmount: 42, nrLuma: 12 }, caption: 'Texture stays with the rock while water remains soft' } },
        { title: 'Sharpen for the destination', body: 'Resize a test export to the smallest size you expect people to see. If the new image shows bright edges around the subject, lower sharpening or radius and export again. Use this check on noisy and clean frames separately.' },
      ],
      quiz: [
        { q: 'Where should you inspect sharpening halos?', options: ['At 100 percent around strong edges', 'Only on the camera histogram', 'Only in the black clipping percentage'], answer: 0, why: 'Halos are local artifacts. Compare individual edges at full size.' },
        { q: 'Which control best targets mid-sized surface details?', options: ['Tint', 'Texture', 'Whites'], answer: 1, why: 'Texture targets local mid-sized contrast while Tint and Whites change other image attributes.' },
      ],
      assignment: { brief: 'Refine a photo with a textured subject and a smooth background. Check the full-resolution view and a small export.', checks: [{ kind: 'changed', label: 'Adjust at least one detail control', keys: ['texture', 'clarity', 'sharpenAmount', 'nrLuma'] }, { kind: 'self', label: 'I checked strong edges and smooth areas at 100 percent' }], tips: ['Inspect shadow noise before adding texture.'] },
    },
    {
      id: 'series-color', title: 'A consistent photo series', tagline: 'Match visual anchors across different lighting conditions', icon: 'sideBySide',
      practice: 'series-grade',
      learn: [
        { title: 'Choose an anchor frame', body: 'Pick the frame whose lighting and subject best define the set. Correct its exposure and white balance before creating a palette. Keep it available in the Library so each later edit can be compared against the same baseline.' },
        { title: 'Match relationships over values', body: 'Compare how bright the subject sits relative to the background and how warm the highlights feel relative to shadows. Photos under different light may need very different slider values to create the same visual relationship.' },
        { title: 'Copy only transferable decisions', body: 'Use Copy settings to carry a grading treatment or curve across your series. Leave crop, white balance, and exposure behind if those decisions were specific to the anchor frame. In the Library, review all thumbnails together after individual correction.' },
        { title: 'Read the sequence at thumbnail size', body: 'Look across the Library for the frame that breaks rhythm. It might be a black point that is heavier than the scene calls for. Correct the odd frame by a small amount, then recheck it full-size so coherence comes with good individual edits.' },
      ],
      quiz: [
        { q: 'What is the best first copy for photos from different lighting conditions?', options: ['Crop and all white balance settings', 'The creative curve and grading, then correct each frame', 'Every slider value'], answer: 1, why: 'Creative treatments can carry across images while lighting corrections often need individual attention.' },
        { q: 'Why compare thumbnails as a group?', options: ['To spot brightness or color outliers', 'To check each individual pixel', 'To create new RAW files'], answer: 0, why: 'A grid makes broad mismatches easier to notice before investigating at full size.' },
      ],
      assignment: { brief: 'Choose two photos with different lighting. Build a shared palette and compare the final thumbnails side by side.', checks: [{ kind: 'self', label: 'I compared both frames in the Library' }, { kind: 'self', label: 'I adjusted lighting per frame and kept a deliberate shared palette' }], tips: ['Check neutrals, deepest shadows, and relative brightness of the subjects.'] },
    },
    {
      id: 'export-review', title: 'Export and final review', tagline: 'Prepare a finished image for the web or a print workflow', icon: 'download',
      practice: 'finishing-check',
      learn: [
        { title: 'Define the destination', body: 'Decide whether the output is a web gallery, a client review, or a print handoff. For web and review, choose dimensions appropriate to where the image will be displayed. Ask your print lab for pixel dimensions and format before making its export.' },
        { title: 'Inspect the actual resized file', body: 'Open the export at intended display size. Check gradients for banding and textured areas for compression artifacts. If a sky breaks into visible blocks, export at higher quality or use a lossless format when the receiving workflow supports it.' },
        { title: 'Finish the grade at the final brightness', body: 'Inspect near-white and near-black details after setting restraint on Whites and Blacks. Check areas where detail matters, such as clouds, dark fabric, or fine branches. Then take a step back and make sure the image retains the contrast needed for its intended viewing environment.' },
        { title: 'Name and verify the delivery', body: 'Keep a working project and export a separate file with a stable name. Verify dimensions and format in a file viewer. For private photos, review the option to retain or strip metadata before exporting. Spot-check each format when sending a batch.' },
      ],
      quiz: [
        { q: 'What should you check to spot artifacts introduced by resizing?', options: ['The exported file', 'The original camera preview only', 'The preset name'], answer: 0, why: 'Resizing and compression artifacts are created in the export, so inspect that exact file.' },
        { q: 'Where should print dimensions and format come from?', options: ['A fixed ratio for every print', 'The output instructions from the print lab', 'The source camera model'], answer: 1, why: 'Print labs have different sizing and delivery requirements.' },
      ],
      assignment: { brief: 'Export a small web copy and a full-size master. Open both and verify that the important detail and color survive.', checks: [{ kind: 'self', label: 'I opened both files and verified dimensions and format' }, { kind: 'self', label: 'I checked edges and gradients in the small copy' }], tips: ['Name the two versions by purpose, then compare them at their intended display sizes.'] },
    },
  ],
};
