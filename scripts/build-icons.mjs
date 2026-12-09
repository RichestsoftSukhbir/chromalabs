// Extracts the Phosphor icons ChromaLab uses (from Iconify, https://icones.js.org/collection/ph)
// into a small local module, so icons render offline without bundling the whole set.
// Run: node scripts/build-icons.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const set = JSON.parse(readFileSync(require.resolve('@iconify-json/ph/icons.json'), 'utf8'));

export const ICONS = {
  undo: 'arrow-u-up-left', redo: 'arrow-u-up-right', download: 'download-simple', export: 'export', open: 'image-square', importPhotos: 'images',
  split: 'square-split-horizontal', sideBySide: 'columns', eye: 'eye', eyeSlash: 'eye-slash', sliders: 'sliders-horizontal', history: 'clock-counter-clockwise',
  presets: 'stack', recipe: 'scroll', reset: 'arrow-counter-clockwise', plus: 'plus', minus: 'minus', x: 'x', fileUp: 'file-arrow-up', fileDown: 'file-arrow-down',
  copy: 'copy', paste: 'clipboard-text', trash: 'trash', pipette: 'eyedropper', camera: 'camera', check: 'check', checkCircle: 'check-circle', circle: 'circle',
  lightbulb: 'lightbulb', arrowLeft: 'arrow-left', arrowRight: 'arrow-right', caretDown: 'caret-down', caretRight: 'caret-right', caretLeft: 'caret-left', menu: 'list',
  crop: 'crop', heal: 'bandaids', masks: 'circle-half', brush: 'paint-brush', linear: 'gradient', radial: 'circle-dashed', luminance: 'sun-dim', colorRange: 'palette',
  star: 'star', starFill: 'star-fill', flag: 'flag', flagFill: 'flag-fill', reject: 'prohibit', grid: 'squares-four', loupe: 'image', survey: 'grid-nine',
  filter: 'funnel', tag: 'tag', info: 'info', trophy: 'trophy', fire: 'fire', play: 'play', pause: 'pause', lock: 'lock-simple', listChecks: 'list-checks',
  target: 'target', wand: 'magic-wand', rotateLeft: 'arrow-counter-clockwise', rotateRight: 'arrow-clockwise', flipH: 'flip-horizontal', flipV: 'flip-vertical',
  aperture: 'aperture', drop: 'drop', sun: 'sun', palette: 'palette', scopes: 'chart-bar', waveform: 'wave-sine', vectorscope: 'crosshair-simple', merge: 'stack-simple',
  duplicate: 'copy-simple', slideshow: 'presentation', zip: 'file-zip', keyboard: 'keyboard', pin: 'push-pin', pinFill: 'push-pin-fill', folder: 'folder-open',
  warning: 'warning', home: 'house', book: 'book-open', graduation: 'graduation-cap', lightning: 'lightning', question: 'question', dots: 'dots-three',
  sparkleFree: 'sun-horizon', gauge: 'gauge', lens: 'circle-notch', frame: 'frame-corners', grain: 'dots-nine', glow: 'sun', blur: 'drop-half', calibration: 'faders',
  detail: 'magnifying-glass-plus', geometry: 'perspective', effects: 'aperture', basic: 'sun-dim', curve: 'chart-line', mixer: 'swatches', grading: 'circles-three',
  zoomIn: 'magnifying-glass-plus', zoomOut: 'magnifying-glass-minus', fit: 'corners-out', fullscreen: 'arrows-out', lessonCard: 'cards', quiz: 'question', task: 'pencil-ruler',
  assignment: 'upload-simple', streak: 'fire', xp: 'lightning', lockKey: 'lock-key', medal: 'medal', heart: 'heart', close: 'x-circle', search: 'magnifying-glass',
  dust: 'sparkle', redeye: 'eye-closed', clone: 'stamp', settings: 'gear-six', print: 'printer', map: 'map-pin', calendar: 'calendar-blank', person: 'user',
  // compose
  move: 'arrows-out-cardinal', marquee: 'selection', lasso: 'lasso', polygon: 'polygon', quickSelect: 'selection-plus', spotHeal: 'bandaids',
  remove: 'eraser', pencil: 'pencil-simple', eraser: 'eraser', bucket: 'paint-bucket', sharpen: 'triangle', smudge: 'hand-pointing', dodge: 'circle-half-tilt',
  burn: 'fire-simple', sponge: 'drop-half-bottom', text: 'text-t', rect: 'rectangle', ellipse: 'circle', line: 'line-segment', hand: 'hand', zoomTool: 'magnifying-glass',
  layers: 'stack-simple', layer: 'square', link: 'link', unlock: 'lock-simple-open', newLayer: 'plus-square', swap: 'arrows-left-right', defaultColors: 'square-half',
  alignLeft: 'text-align-left', alignCenter: 'text-align-center', alignRight: 'text-align-right', bold: 'text-b', italic: 'text-italic', subject: 'user-focus', sky: 'cloud-sun',
  inverse: 'selection-inverse', upscale: 'arrows-out', crown: 'crown-simple', mountains: 'mountains', transform: 'bounding-box', exposure: 'plus-minus', levels: 'chart-bar-horizontal',
  vibrance: 'drop-simple', hue: 'rainbow', balance: 'scales', bw: 'circle-half', photoFilter: 'camera-plus', invert: 'swap', posterize: 'stairs', threshold: 'square-half',
  gradientMap: 'gradient', selective: 'eyedropper-sample', fx: 'sparkle', clip: 'arrow-elbow-down-right', adjustLayer: 'circle-half-tilt', brain: 'brain', newFile: 'file-plus',
  save: 'floppy-disk', image: 'image', pen: 'pen-nib', navigator: 'compass', ruler: 'ruler', fileImage: 'file-image', panel: 'sidebar-simple', focus: 'crosshair', face: 'smiley', stack: 'stack', chevronDown: 'caret-down',
};

const out = {};
const missing = [];
for (const [key, name] of Object.entries(ICONS)) {
  const icon = set.icons[name];
  if (!icon) { missing.push(name); continue; }
  out[key] = { body: icon.body, width: icon.width ?? set.width ?? 256, height: icon.height ?? set.height ?? 256 };
}
if (missing.length) { console.error('Missing icons:', missing.join(', ')); process.exit(1); }
const file = `// Generated by scripts/build-icons.mjs from @iconify-json/ph (Phosphor, MIT). Do not edit.\n` +
  `export const ICON_DATA = ${JSON.stringify(out)} as const;\n` +
  `export type IconName = keyof typeof ICON_DATA;\n`;
writeFileSync(new URL('../src/components/ui/icon-data.ts', import.meta.url), file);
console.log(`Wrote ${Object.keys(out).length} icons`);
