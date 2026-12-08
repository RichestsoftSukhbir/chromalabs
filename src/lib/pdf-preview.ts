export async function loadPdfPreview(file: Blob) {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
  const assets = new URL('/vendor/pdfjs/', window.location.origin);
  return pdfjs.getDocument({
    data: await file.arrayBuffer(),
    cMapUrl: new URL('cmaps/', assets).href,
    cMapPacked: true,
    iccUrl: new URL('iccs/', assets).href,
    standardFontDataUrl: new URL('standard_fonts/', assets).href,
    wasmUrl: new URL('wasm/', assets).href,
    useSystemFonts: true,
  });
}

export async function renderPdfImage(page: import('pdfjs-dist').PDFPageProxy, format: 'png' | 'jpeg') {
  const original = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(2, 4096 / Math.max(original.width, original.height)) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  try {
    await page.render({ canvas, viewport, background: '#ffffff' }).promise;
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(
      (blob) => blob?.type === `image/${format}` ? resolve(blob) : reject(new Error('The browser could not encode this PDF page.')),
      `image/${format}`, .9,
    ));
  } finally { canvas.width = canvas.height = 0; page.cleanup(); }
}
