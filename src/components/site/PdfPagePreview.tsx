'use client';

import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { loadPdfPreview } from '@/lib/pdf-preview';
import type { PdfNote } from '@/lib/pdf-tools';

export function PdfPagePreview({ file, page, overlays = [] }: { file: File; page: number; overlays?: readonly PdfNote[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState<{ file: File; document?: PDFDocumentProxy; failed?: boolean }>();
  const [rendered, setRendered] = useState<{ document: PDFDocumentProxy; page: number; scale?: number }>();

  useEffect(() => {
    let active = true;
    let loading: PDFDocumentLoadingTask | undefined;
    void (async () => {
      try {
        loading = await loadPdfPreview(file);
        if (!active) { await loading.destroy(); return; }
        const document = await loading.promise;
        if (active) setReady({ file, document });
      } catch { if (active) setReady({ file, failed: true }); }
    })();
    return () => {
      active = false;
      void loading?.destroy().catch(() => {});
    };
  }, [file]);

  const document = ready?.file === file ? ready.document : undefined;

  useEffect(() => {
    const element = canvas.current;
    if (!document || !element) return;
    let active = true;
    let task: RenderTask | undefined;
    void (async () => {
      try {
        const pdfPage = await document.getPage(page + 1);
        if (!active) return;
        const original = pdfPage.getViewport({ scale: 1 });
        const scale = Math.min(1.5, 1050 / Math.max(original.width, original.height));
        const viewport = pdfPage.getViewport({ scale });
        element.width = Math.ceil(viewport.width);
        element.height = Math.ceil(viewport.height);
        task = pdfPage.render({ canvas: element, viewport, background: '#ffffff' });
        await task.promise;
        if (active) setRendered({ document, page, scale });
      } catch {
        if (active) setRendered({ document, page });
      }
    })();
    return () => { active = false; task?.cancel(); };
  }, [document, page]);

  const current = rendered?.document === document && rendered?.page === page ? rendered : undefined;
  const failed = (ready?.file === file && ready.failed) || Boolean(current && current.scale === undefined);

  return <div className="pdf-browser-preview">
    {failed && <p role="status">This page could not be rendered in the preview.</p>}
    {!failed && !current && <p role="status">Rendering page {page + 1}…</p>}
    <div className="pdf-preview-surface" hidden={!current?.scale}>
      <canvas ref={canvas} role="img" aria-label={`Preview of page ${page + 1}`} />
      {current?.scale && <div className="pdf-preview-notes" aria-hidden="true">
        {overlays.filter((note) => note.page === page && note.text).map((note, index) =>
          <span key={index} style={{ left: `${note.left}%`, top: `${note.top}%`, transform: `translate(-${note.left}%, -${note.top}%)`, fontSize: `${Math.max(7, note.size * .72)}px` }}>{note.text}</span>,
        )}
      </div>}
    </div>
  </div>;
}
