import { defaultExportOptions, encode, exportDims } from './export';
import { imageFormats, matchesImageSource, type ImageOutput } from './image-formats';
import { decodeFile, MAX_FILE_BYTES } from './editor-actions';

const maxPixels = 120_000_000;
const maxEdge = 16384;

function checkImageSize(width: number, height: number) {
  if (!width || !height || width > maxEdge || height > maxEdge || width * height > maxPixels) {
    throw new Error('This image is too large for the converter or has invalid dimensions.');
  }
}

function bitmapFromPixels(data: ArrayLike<number>, width: number, height: number) {
  checkImageSize(width, height);
  return createImageBitmap(new ImageData(new Uint8ClampedArray(data), width, height));
}

async function decodeViaImage(blob: Blob) {
  const url = URL.createObjectURL(blob);
  try {
    // An image resource sandbox disables SVG script and external references.
    const image = new Image();
    image.src = url;
    await image.decode();
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    checkImageSize(width, height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The browser could not render this image.');
    context.drawImage(image, 0, 0, width, height);
    return await createImageBitmap(canvas);
  } finally { URL.revokeObjectURL(url); }
}

async function decodeSvg(file: File) {
  const markup = await file.text();
  if (/<!doctype/i.test(markup)) throw new Error('SVG document type declarations are not supported.');
  const root = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
  if (root.localName !== 'svg' || root.namespaceURI !== 'http://www.w3.org/2000/svg') throw new Error('Choose a valid SVG file.');
  return decodeViaImage(new Blob([markup], { type: 'image/svg+xml' }));
}

async function decodeIco(file: File) {
  const bytes = await file.arrayBuffer();
  const view = new DataView(bytes);
  if (view.byteLength < 6 || view.getUint16(0, true) !== 0 || view.getUint16(2, true) !== 1) throw new Error('Choose a valid ICO file.');
  const count = view.getUint16(4, true);
  const directoryEnd = 6 + count * 16;
  if (!count || directoryEnd > view.byteLength) throw new Error('This icon directory is incomplete.');
  const entries: { start: number; end: number; area: number }[] = [];
  for (let offset = 6; offset < directoryEnd; offset += 16) {
    const width = view.getUint8(offset) || 256;
    const height = view.getUint8(offset + 1) || 256;
    const start = view.getUint32(offset + 12, true);
    const end = start + view.getUint32(offset + 8, true);
    if (start >= directoryEnd && end <= view.byteLength && end - start >= 8 && view.getUint32(start) === 0x89504e47) {
      entries.push({ start, end, area: width * height });
    }
  }
  entries.sort((a, b) => b.area - a.area);
  for (const { start, end } of entries) {
    try { return await createImageBitmap(new Blob([bytes.slice(start, end)], { type: 'image/png' })); }
    catch { /* Try the next embedded image. */ }
  }
  return decodeViaImage(new Blob([bytes], { type: 'image/x-icon' }));
}

export async function decodeUtilityImage(file: File) {
  if (file.size > MAX_FILE_BYTES) throw new Error('This image is over 250 MB.');
  if (matchesImageSource(file, 'heic')) {
    const { heicTo } = await import('heic-to/csp');
    return await heicTo({ blob: file, type: 'bitmap' });
  }
  if (matchesImageSource(file, 'tiff')) {
    const UTIF = (await import('utif')).default;
    const bytes = await file.arrayBuffer();
    const directories = UTIF.decode(bytes);
    const first = directories[0];
    if (!first) throw new Error('No readable image was found in this TIFF.');
    checkImageSize(first.t256?.[0] ?? 0, first.t257?.[0] ?? 0);
    UTIF.decodeImage(bytes, first, directories);
    if (!first.width || !first.height) throw new Error('This TIFF compression or page is unsupported.');
    return bitmapFromPixels(UTIF.toRGBA8(first), first.width, first.height);
  }
  if (matchesImageSource(file, 'psd')) {
    const { readPsd } = await import('ag-psd');
    const bytes = await file.arrayBuffer();
    if (bytes.byteLength < 26) throw new Error('This PSD is incomplete.');
    const header = new DataView(bytes);
    checkImageSize(header.getUint32(18), header.getUint32(14));
    const { imageData } = readPsd(bytes, { skipLayerImageData: true, skipThumbnail: true, skipLinkedFilesData: true, useImageData: true });
    if (!imageData || !(imageData.data instanceof Uint8ClampedArray || imageData.data instanceof Uint8Array)) {
      throw new Error('Save this PSD with an 8-bit composite preview and try again.');
    }
    return bitmapFromPixels(imageData.data, imageData.width, imageData.height);
  }
  if (matchesImageSource(file, 'ico')) return decodeIco(file);
  if (matchesImageSource(file, 'svg')) return decodeSvg(file);
  return decodeFile(file, file.name);
}

function pngBlob(canvas: HTMLCanvasElement) {
  return encode(canvas, { ...defaultExportOptions(), format: 'png', metadata: 'none' }, null);
}

export async function imagePreview(source: ImageBitmap | HTMLCanvasElement, maxEdge = 960) {
  const [width, height] = exportDims(source.width, source.height, 'long', maxEdge);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not render a preview.');
  context.drawImage(source, 0, 0, width, height);
  return pngBlob(canvas);
}

function encodeBmp({ data, width, height }: ImageData) {
  const stride = Math.ceil(width * 3 / 4) * 4;
  const pixels = stride * height;
  const bytes = new ArrayBuffer(54 + pixels);
  const header = new DataView(bytes);
  header.setUint16(0, 0x4d42, true);
  header.setUint32(2, bytes.byteLength, true);
  header.setUint32(10, 54, true);
  header.setUint32(14, 40, true);
  header.setInt32(18, width, true);
  header.setInt32(22, -height, true);
  header.setUint16(26, 1, true);
  header.setUint16(28, 24, true);
  header.setUint32(34, pixels, true);
  const output = new Uint8Array(bytes);
  for (let row = 0; row < height; row++) {
    for (let col = 0, position = 54 + row * stride; col < width; col++, position += 3) {
      const offset = (row * width + col) * 4;
      output[position] = data[offset + 2];
      output[position + 1] = data[offset + 1];
      output[position + 2] = data[offset];
    }
  }
  return new Blob([bytes], { type: 'image/bmp' });
}

async function encodeIco(canvas: HTMLCanvasElement) {
  const png = await pngBlob(canvas);
  const header = new DataView(new ArrayBuffer(22));
  header.setUint16(2, 1, true);
  header.setUint16(4, 1, true);
  header.setUint8(6, canvas.width % 256);
  header.setUint8(7, canvas.height % 256);
  header.setUint16(10, 1, true);
  header.setUint16(12, 32, true);
  header.setUint32(14, png.size, true);
  header.setUint32(18, header.byteLength, true);
  return new Blob([header.buffer, png], { type: 'image/x-icon' });
}

async function encodeGif({ data, width, height }: ImageData) {
  const { GIFEncoder, quantize, applyPalette } = await import('gifenc');
  const palette = quantize(data, 256, { format: 'rgba4444', oneBitAlpha: true });
  const transparentIndex = palette.findIndex((color) => color[3] === 0);
  const encoder = GIFEncoder();
  encoder.writeFrame(applyPalette(data, palette, 'rgba4444'), width, height, {
    palette, transparent: transparentIndex >= 0, transparentIndex: Math.max(0, transparentIndex),
  });
  encoder.finish();
  return new Blob([new Uint8Array(encoder.bytes())], { type: 'image/gif' });
}

export async function convertImage(file: File, settings: { output: ImageOutput; quality: number; background: string; edge?: number; iconSize: number }) {
  const { output, quality, background, edge, iconSize } = settings;
  const bitmap = await decodeUtilityImage(file);
  const canvas = document.createElement('canvas');
  try {
    const [drawWidth, drawHeight] = output === 'ico'
      ? exportDims(bitmap.width, bitmap.height, 'long', iconSize)
      : edge ? exportDims(bitmap.width, bitmap.height, 'long', edge) : [bitmap.width, bitmap.height];
    const width = output === 'ico' ? iconSize : drawWidth;
    const height = output === 'ico' ? iconSize : drawHeight;
    checkImageSize(width, height);
    const alpha = output !== 'jpeg' && output !== 'bmp';
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha });
    if (!ctx) throw new Error('This browser could not prepare the image.');
    ctx.imageSmoothingQuality = 'high';
    if (!alpha) { ctx.fillStyle = background; ctx.fillRect(0, 0, width, height); }
    ctx.drawImage(bitmap, Math.floor((width - drawWidth) / 2), Math.floor((height - drawHeight) / 2), drawWidth, drawHeight);

    const blob = output === 'ico' ? await encodeIco(canvas)
      : output === 'gif' ? await encodeGif(ctx.getImageData(0, 0, width, height))
      : output === 'bmp' ? encodeBmp(ctx.getImageData(0, 0, width, height))
      : await encode(canvas, { ...defaultExportOptions(), format: output, quality, metadata: 'none' }, null);
    if (!imageFormats[output].mime.some((type) => type === blob.type)) {
      throw new Error(`This browser cannot export ${imageFormats[output].label}.`);
    }
    const name = `${file.name.replace(/\.[^.]*$/, '') || 'image'}.${imageFormats[output].extensions[0]}`;
    // Native web image codecs display the real download. TIFF gets a PNG preview of the encoded pixels.
    const preview = output === 'tiff' ? await imagePreview(canvas) : blob;
    return { name, blob, preview, width, height };
  } finally {
    bitmap.close();
    canvas.width = canvas.height = 0;
  }
}
