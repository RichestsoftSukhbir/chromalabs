// Sample photos bundled with the app (public/samples). Each one is a real camera RAW file from
// raw.pixls.us (CC0), developed neutrally — camera white balance, standard gamma, no contrast,
// saturation or look added — so it shows what a photo looks like before any grading.
// They power the studio samples, every lesson and exercise, and the preset previews.

export type Scene = {
  id: string;
  name: string;
  note: string;
  src: string;
  width: number;
  height: number;
  /** camera that recorded the RAW file */
  camera: string;
  /** original RAW file */
  source: string;
};

export const SAMPLE_LICENSE = 'CC0 · raw.pixls.us';

export const SCENES: Scene[] = [
  { id: 'red-rocks', name: "Red rocks at sunrise", note: "Warm low sun on sandstone under a pale sky", src: '/samples/red-rocks.jpg', width: 2400, height: 1600, camera: "Fujifilm X-T30 III", source: "https://raw.pixls.us/getfile.php/8769/nice/Fujifilm%20-%20X-T30%20III%20-%2014bit%20compressed%20(3:2).RAF" },
  { id: 'castle-forest', name: "Castle above the forest", note: "Aerial view, dark and hazy straight out of the camera", src: '/samples/castle-forest.jpg', width: 2400, height: 1800, camera: "DJI FC4382", source: "https://raw.pixls.us/getfile.php/7823/nice/DJI%20-%20FC4382%20-%2016bit%20(4:3).DNG" },
  { id: 'street-cyclist', name: "Street cyclist", note: "City color: a yellow bus, a blue bike, grey asphalt", src: '/samples/street-cyclist.jpg', width: 2400, height: 1604, camera: "Ricoh GR IIIx", source: "https://raw.pixls.us/getfile.php/5818/nice/Ricoh%20-%20GR%20IIIx%20-%2014bit%20(3:2).DNG" },
  { id: 'foggy-field', name: "Foggy field", note: "Low-contrast fog that hides the horizon", src: '/samples/foggy-field.jpg', width: 2400, height: 1800, camera: "Xiaomi M2010J19CG", source: "https://raw.pixls.us/getfile.php/4233/nice/Xiaomi%20-%20M2010J19CG%20-%2016bit%20(4:3).dng" },
  { id: 'checker-bike', name: "Color checker", note: "A reference card under strong red light", src: '/samples/checker-bike.jpg', width: 2400, height: 1351, camera: "Sigma fp", source: "https://raw.pixls.us/getfile.php/7281/nice/Sigma%20-%20fp%20-%2012bit%20(16:9).DNG" },
  { id: 'garden-flowers', name: "Garden flowers", note: "Pink blooms and foliage against a plain wall", src: '/samples/garden-flowers.jpg', width: 2400, height: 1802, camera: "Panasonic DC-FZ83", source: "https://raw.pixls.us/getfile.php/9547/nice/Panasonic%20-%20DC-FZ83%20-%201:1.RW2" },
  { id: 'tree-clouds', name: "Tree and clouds", note: "Bright sky, deep greens and a distant valley", src: '/samples/tree-clouds.jpg', width: 2400, height: 1792, camera: "OM System OM-5 Mark II", source: "https://raw.pixls.us/getfile.php/8549/nice/OM%20System%20-%20OM-5%20Mark%20II%20-%2016bit%20(4:3).ORF" },
  { id: 'mossy-waterfall', name: "Mossy waterfall", note: "Shaded rock, ferns and moving water", src: '/samples/mossy-waterfall.jpg', width: 2400, height: 1598, camera: "Samsung GX-1L", source: "https://raw.pixls.us/getfile.php/8115/nice/Samsung%20-%20GX-1L%20-%2012bit%20(3:2).PEF" },
  { id: 'city-rooftops', name: "City rooftops", note: "Overcast sunset over rail yards and towers", src: '/samples/city-rooftops.jpg', width: 2400, height: 1354, camera: "Leica D-LUX 6", source: "https://raw.pixls.us/getfile.php/6011/nice/Leica%20-%20D-LUX%206%20-%2016:9.RWL" },
  { id: 'aerial-lake', name: "Lake from above", note: "Drone shot with water, fields and a motorway", src: '/samples/aerial-lake.jpg', width: 2400, height: 1350, camera: "DJI FC7303", source: "https://raw.pixls.us/getfile.php/4898/nice/DJI%20-%20FC7303%20-%2016bit%20(16:9).DNG" },
  { id: 'railway-meadow', name: "Railway meadow", note: "Evening light on dry grass and a single track", src: '/samples/railway-meadow.jpg', width: 2400, height: 1350, camera: "Nokia Lumia 930", source: "https://raw.pixls.us/getfile.php/2916/nice/Nokia%20-%20Lumia%20930%20-%2010bit%20(16:9).dng" },
];

export const getScene = (id: string) => SCENES.find((s) => s.id === id);

const cache = new Map<string, Promise<ImageBitmap>>();

/** Fetches and decodes a sample photo once per page load. */
export function loadScene(id: string): Promise<ImageBitmap> {
  const scene = getScene(id) ?? SCENES[0];
  let p = cache.get(scene.id);
  if (!p) {
    p = fetch(scene.src)
      .then((r) => { if (!r.ok) throw new Error(`Could not load ${scene.name}`); return r.blob(); })
      .then((b) => createImageBitmap(b, { premultiplyAlpha: 'none' }));
    p.catch(() => cache.delete(scene.id));
    cache.set(scene.id, p);
  }
  return p;
}
