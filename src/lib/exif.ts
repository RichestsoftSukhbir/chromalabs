'use client';

// Camera metadata from JPEG, PNG, WebP, AVIF, TIFF and most RAW containers via exifr.

import type { PhotoMeta } from '@/lib/storage';

export async function readMeta(file: Blob): Promise<PhotoMeta> {
  try {
    const exifr = (await import('exifr')).default;
    const t = await exifr.parse(file, { tiff: true, exif: true, gps: true, xmp: false, icc: false, iptc: false, mergeOutput: true });
    if (!t) return {};
    const date = t.DateTimeOriginal ?? t.CreateDate ?? t.ModifyDate;
    const ts = date instanceof Date ? date.getTime() : undefined;
    return {
      make: t.Make, model: t.Model, lens: t.LensModel ?? t.Lens,
      iso: t.ISO ?? t.ISOSpeedRatings, exposureTime: t.ExposureTime, fNumber: t.FNumber, focalLength: t.FocalLength,
      capturedAt: ts && Number.isFinite(ts) ? ts : undefined,
      gps: Number.isFinite(t.latitude) && Number.isFinite(t.longitude) ? { lat: t.latitude, lon: t.longitude } : undefined,
      software: t.Software, copyright: t.Copyright, artist: t.Artist,
    };
  } catch {
    return {};
  }
}

export function formatShutter(t?: number) {
  if (!t) return '';
  return t >= 1 ? `${+t.toFixed(1)}s` : `1/${Math.round(1 / t)}s`;
}

export function describeMeta(m?: PhotoMeta): string {
  if (!m) return '';
  return [m.fNumber && `f/${+m.fNumber.toFixed(1)}`, formatShutter(m.exposureTime), m.iso && `ISO ${m.iso}`, m.focalLength && `${Math.round(m.focalLength)}mm`].filter(Boolean).join(' · ');
}
