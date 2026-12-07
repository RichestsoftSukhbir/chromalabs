'use client';

import { loadSource } from '@/lib/editor-actions';
import { defaultExportOptions, exportSource } from '@/lib/export';
import { normalize } from '@/lib/recipe/recipe';
import { getProject } from '@/lib/storage';

export async function buildContactSheet(ids: string[], columns: number, onProgress: (done: number) => void) {
  const tileWidth = 360, tileHeight = 258, gap = 16, margin = 24, imageHeight = 222;
  const rows = Math.ceil(ids.length / columns);
  const canvas = document.createElement('canvas');
  canvas.width = columns * tileWidth + (columns - 1) * gap + 2 * margin;
  canvas.height = rows * tileHeight + (rows - 1) * gap + 2 * margin + 32;
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('Contact sheet canvas could not be created.');

  context.fillStyle = '#f3f4f7';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#171a21';
  context.font = '600 19px system-ui';
  context.fillText('ChromaLab contact sheet', margin, margin + 18);
  const options = { ...defaultExportOptions(), size: 'long', sizeValue: tileWidth, metadata: 'none' } as const;
  let failed = 0;

  for (const [index, id] of ids.entries()) {
    const x = margin + index % columns * (tileWidth + gap);
    const y = margin + 32 + Math.floor(index / columns) * (tileHeight + gap);
    context.fillStyle = '#dfe3ea';
    context.fillRect(x, y, tileWidth, imageHeight);
    let name = 'Unavailable photo';
    try {
      const project = await getProject(id);
      if (!project) throw new Error('Missing project');
      name = project.name;
      const { image } = await loadSource(project);
      try {
        const preview = await createImageBitmap(await exportSource(image, normalize(project.recipe), options));
        try {
          const scale = Math.min(tileWidth / preview.width, imageHeight / preview.height);
          const width = preview.width * scale, height = preview.height * scale;
          context.drawImage(preview, x + (tileWidth - width) / 2, y + (imageHeight - height) / 2, width, height);
        } finally { preview.close(); }
      } finally {
        if (project.source.kind !== 'scene' && image instanceof ImageBitmap) image.close();
      }
    } catch {
      failed++;
      name = `${name} · unavailable`;
    }
    context.fillStyle = '#171a21';
    context.font = '14px system-ui';
    context.fillText(`${String(index + 1).padStart(2, '0')}  ${name.slice(0, 70)}`, x, y + imageHeight + 23, tileWidth);
    onProgress(index + 1);
  }
  if (failed === ids.length) throw new Error('None of the selected photos could be rendered.');
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
  if (!blob) throw new Error('The contact sheet could not be encoded.');
  return { blob, failed };
}
