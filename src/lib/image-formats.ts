export const RAW_EXTENSIONS = ['dng', 'cr2', 'cr3', 'crw', 'nef', 'nrw', 'arw', 'srf', 'sr2', 'raf', 'orf', 'ori', 'rw2', 'rwl', 'pef', 'srw', '3fr', 'fff', 'iiq', 'erf', 'kdc', 'dcr', 'mrw', 'mos', 'x3f', 'raw', 'gpr'];

type ImageFormat = {
  label: string; slug: string; extensions: readonly string[]; mime: readonly string[];
  description: string; check: string; use: string; raw?: boolean;
};

const rawFormat = (ext: string, camera: string, note: string): ImageFormat => ({
  label: ext.toUpperCase(), slug: ext, extensions: [ext], mime: [], raw: true,
  description: `${ext.toUpperCase()} is a RAW format ${camera}. ${note}`,
  check: 'The image is developed from the camera data with a neutral look. Keep the RAW original if you may want to adjust exposure, white balance, or highlights again.',
  use: 'Make a readily viewable copy of a camera original for delivery, review, or use in an app that cannot read the sensor data.',
});

export const imageFormats = {
  jpeg: { label: 'JPG', slug: 'jpg', extensions: ['jpg', 'jpeg', 'jpe'], mime: ['image/jpeg'], description: 'JPEG is a lossy raster format commonly used for photos. It does not store an alpha channel.', check: 'Check fine detail around hair, lettering, and high-contrast edges. Re-encoding cannot recover detail lost in the source JPEG.', use: 'Deliver a photo to a service, printer, or application that expects a JPEG.' },
  png: { label: 'PNG', slug: 'png', extensions: ['png', 'apng'], mime: ['image/png', 'image/apng'], description: 'PNG stores raster pixels losslessly and can carry an alpha channel with gradual transparency.', check: 'Inspect fine text and transparent edges against a contrasting background. Animated PNG input is rendered as a still frame.', use: 'Keep sharp screenshots, diagrams, icons, and transparent artwork in a widely supported raster format.' },
  webp: { label: 'WebP', slug: 'webp', extensions: ['webp'], mime: ['image/webp'], description: 'WebP is a web image format that supports alpha transparency and both lossy and lossless encoding.', check: 'Compare the final byte count and examine gradients at your chosen quality. This converter produces a still image.', use: 'Prepare smaller website photos and transparent graphics when your publishing workflow supports WebP.' },
  tiff: { label: 'TIFF', slug: 'tiff', extensions: ['tif', 'tiff'], mime: ['image/tiff', 'image/x-tiff'], description: 'TIFF is a flexible raster container used for scans, archival copies, and print workflows. It can contain multiple images and different sample depths.', check: 'This converter reads the first image in a supported TIFF and produces an 8-bit RGB or RGBA raster. Keep the original if you need its additional pages, bit depth, or color profile.', use: 'Create an 8-bit TIFF copy when a printing or image-processing workflow asks for TIFF.' },
  gif: { label: 'GIF', slug: 'gif', extensions: ['gif'], mime: ['image/gif'], description: 'GIF is a palette-based format with at most 256 colors per frame. It can contain animation or a single still.', check: 'Only one frame is used. GIF output uses a reduced palette and either fully transparent or fully opaque pixels, so gradients and soft shadows can change.', use: 'Create a single-frame GIF for legacy workflows or extract a still from an animated source.' },
  bmp: { label: 'BMP', slug: 'bmp', extensions: ['bmp', 'dib'], mime: ['image/bmp', 'image/x-ms-bmp', 'image/x-bmp'], description: 'BMP is a bitmap format commonly associated with Windows applications and older software.', check: 'BMP output is an uncompressed 24-bit bitmap. Transparent pixels are filled with the selected background and files can be substantially larger than PNG or JPG.', use: 'Supply a bitmap to older Windows software, device utilities, or systems that explicitly require BMP.' },
  ico: { label: 'ICO', slug: 'ico', extensions: ['ico'], mime: ['image/x-icon', 'image/vnd.microsoft.icon'], description: 'ICO is an icon container that can include multiple sizes of a small image.', check: 'ICO input uses the image selected by the browser. Output is one transparent, PNG-backed square icon. Rectangular artwork is centered and padded.', use: 'Make a favicon or a small application icon from artwork that stays readable at small sizes.' },
  avif: { label: 'AVIF', slug: 'avif', extensions: ['avif'], mime: ['image/avif'], description: 'AVIF packages still images using AV1 compression. It can carry transparency and high-bit-depth color.', check: 'Decoding depends on the browser. The exported still uses standard 8-bit browser color values, so HDR and original color data may change.', use: 'Turn a web AVIF into a format accepted by your editor, document workflow, or upload form.' },
  heic: { label: 'HEIC', slug: 'heic', extensions: ['heic', 'heif'], mime: ['image/heic', 'image/heif'], description: 'HEIC and HEIF are image containers commonly used by iPhone and iPad cameras, including photos that may have auxiliary images.', check: 'The decoder extracts the primary still image. Motion, depth data, and camera metadata are excluded from the result.', use: 'Open and share a phone photo in applications that do not accept HEIC or HEIF directly.' },
  svg: { label: 'SVG', slug: 'svg', extensions: ['svg'], mime: ['image/svg+xml'], description: 'SVG describes scalable artwork using shapes, paths, and text.', check: 'Only self-contained artwork can render faithfully. External fonts, linked images, animation, and scripts do not run in the image preview. Exporting creates pixels, so keep the SVG for future editing.', use: 'Rasterize a logo, icon, or diagram for an upload form or tool that only accepts bitmap images.' },
  psd: { label: 'PSD', slug: 'psd', extensions: ['psd'], mime: ['image/vnd.adobe.photoshop', 'image/x-photoshop'], description: 'PSD can store a layered Photoshop document along with a saved composite preview.', check: 'This tool reads a supported saved composite. It does not rebuild layers, smart objects, or effects. If the composite is missing, resave with compatibility enabled or export a flattened copy.', use: 'Create a review or distribution image from the visible composite of a layered PSD.' },
  jfif: { label: 'JFIF', slug: 'jfif', extensions: ['jfif'], mime: [], description: 'JFIF is a file interchange container for JPEG-compressed image data. Some applications save ordinary JPEG photos with this extension.', check: 'Decoding and exporting creates a new raster file. A PNG output prevents another lossy pass but cannot restore details already discarded by JPEG compression.', use: 'Prepare a downloaded .jfif file for a website or app that expects a standard extension.' },
  raw: { label: 'RAW', slug: 'raw', extensions: RAW_EXTENSIONS, mime: [], raw: true, description: 'Camera RAW files retain sensor data and camera-specific information before a photo is rendered for viewing.', check: 'Supported files are developed locally with a neutral look. Camera model and compression options affect compatibility.', use: 'Make a viewable copy of a camera file while keeping the untouched original for Studio.' },
  dng: rawFormat('dng', 'used by several camera makers and RAW workflows', 'DNG can contain sensor data or a previously developed linear image.'),
  cr2: rawFormat('cr2', 'used by many Canon DSLR cameras', 'CR2 support depends on the camera and shooting mode.'),
  cr3: rawFormat('cr3', 'used by newer Canon cameras', 'Standard RAW and compressed C-RAW are separate capture options, and support can vary.'),
  crw: rawFormat('crw', 'used by older Canon digital cameras', 'It predates Canon’s CR2 and CR3 formats.'),
  nef: rawFormat('nef', 'used by Nikon cameras', 'Bit depth and compression depend on the camera’s capture settings.'),
  nrw: rawFormat('nrw', 'used by some Nikon compact cameras', 'It is distinct from the NEF files used by many other Nikon models.'),
  arw: rawFormat('arw', 'used by Sony cameras', 'Sony offers several compression and capture modes across camera generations.'),
  raf: rawFormat('raf', 'used by Fujifilm cameras', 'The camera model determines the sensor layout and available compression settings.'),
  orf: rawFormat('orf', 'used by Olympus and OM System cameras', 'Camera picture settings may affect the appearance of the embedded preview.'),
  rw2: rawFormat('rw2', 'used by many Panasonic Lumix cameras', 'Some capture modes and newer models may require updated decoder support.'),
  pef: rawFormat('pef', 'used by some Pentax cameras', 'Some Pentax models can also record DNG files.'),
  srw: rawFormat('srw', 'used by Samsung digital cameras', 'It requires camera-aware RAW decoding.'),
  x3f: rawFormat('x3f', 'used by some Sigma cameras', 'Available support depends on the camera and its sensor variant.'),
  '3fr': rawFormat('3fr', 'used by Hasselblad cameras', 'Large medium-format captures can require considerable browser memory.'),
  iiq: rawFormat('iiq', 'used by Phase One cameras and digital backs', 'The compression variant depends on the camera and capture settings.'),
} satisfies Record<string, ImageFormat>;

export type ImageSource = keyof typeof imageFormats;
export const outputFormats = ['jpeg', 'png', 'webp', 'tiff', 'gif', 'bmp', 'ico'] as const;
export type ImageOutput = typeof outputFormats[number];
export const sourceFormats = Object.keys(imageFormats) as ImageSource[];
export const formatOptions = outputFormats.map((value) => ({ value, label: imageFormats[value].label }));
export const inspectImageFormat = (format: ImageSource): ImageFormat => imageFormats[format];

export function imagePickerAccept(source?: ImageSource) {
  return [...new Set((source ? [source] : sourceFormats).flatMap((id) => {
    const spec = imageFormats[id];
    return [...spec.mime, ...spec.extensions.map((ext) => '.' + ext)];
  }))].join(',');
}

export function matchesImageSource(file: { name: string; type: string }, source: ImageSource) {
  const ext = file.name.toLowerCase().split('.').pop() ?? '';
  const spec = inspectImageFormat(source);
  return spec.extensions.includes(ext) || spec.mime.includes(file.type);
}
