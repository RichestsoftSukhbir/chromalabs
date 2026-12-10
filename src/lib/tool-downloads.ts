export async function downloadZip(entries: readonly { name: string; blob: Blob }[], filename: string) {
  const { zipSync } = await import('fflate');
  const { download } = await import('@/lib/editor-actions');
  const files: Record<string, Uint8Array> = Object.create(null);
  for (const { name, blob } of entries) {
    const safeName = name.replace(/[\\/]/g, '_');
    const ext = safeName.lastIndexOf('.');
    const stem = ext > 0 ? safeName.slice(0, ext) : safeName;
    const suffix = ext > 0 ? safeName.slice(ext) : '';
    let key = safeName;
    for (let number = 2; Object.hasOwn(files, key); number++) key = `${stem}-${number}${suffix}`;
    files[key] = new Uint8Array(await blob.arrayBuffer());
  }
  download(new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' }), filename);
}
