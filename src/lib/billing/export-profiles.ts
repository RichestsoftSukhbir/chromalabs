import type { ExportOptions } from '@/lib/export';

export type ExportProfile = {
  name: string;
  options: Pick<ExportOptions, 'format' | 'quality' | 'size' | 'sizeValue' | 'sharpen' | 'sharpenAmount' | 'metadata' | 'fileName'>;
};

export const EXPORT_PROFILES: ExportProfile[] = [
  { name: 'Client proof · 1600 px', options: { format: 'jpeg', quality: 83, size: 'long', sizeValue: 1600, sharpen: 'screen', sharpenAmount: 'low', metadata: 'none', fileName: '{name}-proof-{n}' } },
  { name: 'Portfolio web · 2560 px', options: { format: 'webp', quality: 91, size: 'long', sizeValue: 2560, sharpen: 'screen', sharpenAmount: 'standard', metadata: 'none', fileName: '{name}-portfolio' } },
  { name: 'Print handoff · full-size TIFF', options: { format: 'tiff', quality: 100, size: 'original', sizeValue: 2048, sharpen: 'none', sharpenAmount: 'standard', metadata: 'none', fileName: '{name}-print' } },
];
