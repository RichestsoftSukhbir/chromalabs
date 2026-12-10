'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { FieldSelect } from '@/components/ui/FieldSelect';
import { buildContactSheet } from '@/lib/contact-sheet';
import { Icon } from '@/components/ui/Icon';
import { toast } from '@/components/ui/Toast';
import { ExportOptionsForm, loadExportPrefs } from '@/components/editor/ExportDialog';
import { EXT, exportSource, fileNameFrom, zip, type ExportOptions } from '@/lib/export';
import { download, loadSource, slug } from '@/lib/editor-actions';
import { getProject } from '@/lib/storage';
import { normalize } from '@/lib/recipe/recipe';

/** Renders each selected photo with its recipe at full size, then downloads one file or a ZIP. */
export function BatchExportDialog({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [opts, setOpts] = useState<ExportOptions>(() => ({ ...loadExportPrefs(), fileName: ids.length > 1 ? '{name}' : '{name}-graded' }));
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [sheet, setSheet] = useState<'idle' | 'checking' | 'locked' | 'ready' | 'error'>('idle');
  const [sheetLimit, setSheetLimit] = useState(36);
  const [columns, setColumns] = useState('3');
  const running = useRef(false);
  useEffect(() => { ref.current?.showModal(); }, []);

  const checkSheet = async () => {
    setSheet('checking');
    try {
      const response = await fetch('/api/billing/contact-sheet', { cache: 'no-store' });
      if (response.status === 403) { setSheet('locked'); return; }
      if (!response.ok) throw new Error();
      const { maxPhotos } = await response.json();
      setSheetLimit(maxPhotos);
      setSheet('ready');
    } catch { setSheet('error'); }
  };

  const exportSheet = async () => {
    const response = await fetch('/api/billing/contact-sheet', { cache: 'no-store' });
    if (!response.ok) throw new Error('An active Pro subscription is required.');
    const { maxPhotos } = await response.json();
    if (ids.length < 2 || ids.length > maxPhotos) throw new Error(`Select 2–${maxPhotos} photos.`);
    const { blob, failed } = await buildContactSheet(ids, Number(columns), (done) => setProgress({ done, total: ids.length }));
    download(blob, 'chromalab-contact-sheet.jpg');
    toast(failed ? `Contact sheet saved with ${failed} unavailable photos` : 'Contact sheet saved');
  };

  const submit = async () => {
    if (running.current) return;
    running.current = true;
    if (sheet === 'ready') setProgress({ done: 0, total: ids.length });
    try {
      if (sheet === 'ready') { await exportSheet(); ref.current?.close(); }
      else await run();
    } catch (error) { toast(error instanceof Error ? error.message : 'Export failed.'); }
    finally { running.current = false; setProgress(null); }
  };

  const run = async () => {
    setProgress({ done: 0, total: ids.length });
    const files: { name: string; blob: Blob }[] = [];
    let failed = 0;
    for (const [i, id] of ids.entries()) {
      const p = await getProject(id);
      try {
        if (!p) throw new Error('missing');
        const { image } = await loadSource(p);
        const blob = await exportSource(image, normalize(p.recipe), opts);
        const ext = blob.type === 'image/tiff' ? 'tif' : blob.type.split('/')[1]?.replace('jpeg', 'jpg') || EXT[opts.format];
        files.push({ name: `${fileNameFrom(opts.fileName, slug(p.name), i)}.${ext}`, blob });
      } catch (e) { console.error(e); failed++; }
      setProgress({ done: i + 1, total: ids.length });
    }
    if (files.length === 1) download(files[0].blob, files[0].name);
    else if (files.length) download(await zip(files), `chromalab-export-${new Date().toISOString().slice(0, 10)}.zip`);
    toast(`Exported ${files.length} photo${files.length === 1 ? '' : 's'}${failed ? `, ${failed} failed` : ''}`);
    setProgress(null);
    ref.current?.close();
  };

  return (
    <dialog ref={ref} className="dialog dialog-wide" onClose={onClose} onCancel={(event) => { if (running.current) event.preventDefault(); }} aria-labelledby="bx-title">
      <form className="dialog-body" onSubmit={(e) => { e.preventDefault(); if (!progress) void submit(); }}>
        <header className="dialog-head">
          <h2 id="bx-title">Export {ids.length} photo{ids.length === 1 ? '' : 's'}</h2>
          <button type="button" className="icon-btn" aria-label="Close" disabled={!!progress} onClick={() => ref.current?.close()}><Icon name="x" /></button>
        </header>
        {ids.length > 1 && sheet !== 'ready' && <button type="button" className="btn btn-secondary self-start" onClick={checkSheet} disabled={!!progress || sheet === 'checking'}>
          {sheet === 'checking' ? 'Checking Pro…' : 'Pro contact sheet'}
        </button>}
        {sheet === 'locked' && <p className="dialog-note" role="status">Contact sheets are included in Pro. <Link className="underline" href="/pricing">Compare plans</Link></p>}
        {sheet === 'error' && <p className="dialog-note" role="status">Could not check Pro access. Try again.</p>}
        {sheet === 'ready' ? <div className="field">
          <p className="dialog-note">Export one JPEG with a numbered preview of every selected edit.</p>
          <FieldSelect label="Contact sheet columns" value={columns} onChange={setColumns} disabled={!!progress}
            options={[{ value: '2', label: '2 columns' }, { value: '3', label: '3 columns' }, { value: '4', label: '4 columns' }]} />
          {ids.length > sheetLimit && <p className="dialog-note" role="status">Select up to {sheetLimit} photos for one sheet.</p>}
          <button type="button" className="btn btn-quiet self-start" disabled={!!progress} onClick={() => setSheet('idle')}>Back to image export</button>
        </div> : <>
          <ExportOptionsForm opts={opts} set={setOpts} batch={ids.length > 1} />
          {ids.length > 1 && <p className="dialog-note">Files are packed into one ZIP download.</p>}
        </>}
        {progress && <div className="busy-bar is-inline" role="progressbar" aria-valuenow={progress.done} aria-valuemax={progress.total}><i style={{ transform: `scaleX(${progress.done / progress.total})` }} /></div>}
        <footer className="dialog-foot">
          <button type="button" className="btn btn-secondary" disabled={!!progress} onClick={() => ref.current?.close()}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={!!progress || !ids.length || (sheet === 'ready' && ids.length > sheetLimit)}>{progress ? `Exporting ${progress.done} of ${progress.total}` : sheet === 'ready' ? 'Download contact sheet' : 'Export'}</button>
        </footer>
      </form>
    </dialog>
  );
}
