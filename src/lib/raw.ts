'use client';

// Camera RAW decoding in the browser with LibRaw compiled to WebAssembly (libraw-wasm, runs in a worker).
// RAW files are developed neutrally: camera white balance, sRGB, auto brightness, no look applied.

import type { PhotoMeta } from '@/lib/storage';

export const RAW_EXTENSIONS = ['dng', 'cr2', 'cr3', 'crw', 'nef', 'nrw', 'arw', 'srf', 'sr2', 'raf', 'orf', 'ori', 'rw2', 'rwl', 'pef', 'srw', '3fr', 'fff', 'iiq', 'erf', 'kdc', 'dcr', 'mrw', 'mos', 'x3f', 'raw', 'gpr'];

export const extensionOf = (name: string) => name.toLowerCase().split('.').pop() ?? '';
export const isRawName = (name: string) => RAW_EXTENSIONS.includes(extensionOf(name));

export async function decodeRaw(file: Blob): Promise<{ bitmap: ImageBitmap; meta: PhotoMeta }> {
  // served from public/ (see scripts/copy-libraw.mjs); not bundled
  const url = '/vendor/libraw/index.js';
  const { default: LibRaw } = (await import(/* turbopackIgnore: true */ /* webpackIgnore: true */ url)) as typeof import('libraw-wasm');
  const raw = new LibRaw();
  try {
    await raw.open(new Uint8Array(await file.arrayBuffer()), { useCameraWb: true, outputBps: 8, userQual: 3, noAutoBright: false, outputColor: 1 });
    const img = await raw.imageData();
    if (!img || !img.width) throw new Error('This RAW file could not be decoded');
    const { width, height, colors } = img;
    const src = img.data as Uint8Array;
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let i = 0, j = 0; i < width * height; i++, j += colors) {
      rgba[i * 4] = src[j];
      rgba[i * 4 + 1] = src[j + (colors > 1 ? 1 : 0)];
      rgba[i * 4 + 2] = src[j + (colors > 2 ? 2 : 0)];
      rgba[i * 4 + 3] = 255;
    }
    const bitmap = await createImageBitmap(new ImageData(rgba, width, height));
    const m = await raw.metadata(false).catch(() => undefined);
    const ts = m?.timestamp ? new Date(m.timestamp).getTime() : undefined;
    const meta: PhotoMeta = {
      make: m?.camera_make || undefined,
      model: m?.camera_model || undefined,
      iso: m?.iso_speed || undefined,
      exposureTime: m?.shutter || undefined,
      fNumber: m?.aperture || undefined,
      focalLength: m?.focal_len || undefined,
      capturedAt: ts && Number.isFinite(ts) && ts > 0 ? ts : undefined,
    };
    return { bitmap, meta };
  } finally {
    raw.dispose();
  }
}
