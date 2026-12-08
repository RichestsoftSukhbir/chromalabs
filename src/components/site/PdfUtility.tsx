'use client';

import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Download, Plus, X } from 'lucide-react';
import type { PdfOperation } from '@/content/tools';
import { imageFormats, imagePickerAccept, matchesImageSource, sourceFormats, type ImageSource } from '@/lib/image-formats';
import type { PdfNote } from '@/lib/pdf-tools';
import { download } from '@/lib/editor-actions';
import { loadPdfPreview, renderPdfImage } from '@/lib/pdf-preview';
import { LocalImagePreview } from './LocalImagePreview';
import { PdfPagePreview } from './PdfPagePreview';
import { downloadZip } from '@/lib/tool-downloads';
import { Button } from '@/components/ui/button';
import { FieldSelect } from '@/components/ui/FieldSelect';
import { ToolFilePicker } from './ToolFilePicker';

type Source = { id: string; file: File; count: number; preview?: Blob };

function move<T>(values: T[], index: number, toward: number) {
  const next = [...values];
  [next[index], next[index + toward]] = [next[index + toward], next[index]];
  return next;
}

const paper = [{ value: 'a4', label: 'A4' }, { value: 'letter', label: 'US Letter' }] as const;
const actionLabels: Record<PdfOperation, string> = {
  create: 'Create PDF', merge: 'Merge PDFs', split: 'Extract pages', organize: 'Save reordered PDF', edit: 'Save annotated PDF', png: 'Convert pages to PNG', jpeg: 'Convert pages to JPG',
};
const defaultNote = { page: 0, text: '', size: 16, left: 0, top: 0 };
const maxFiles = 20;
const maxBytes = 100 * 1024 * 1024;

function QueueButtons({ label, index, length, disabled, onMove, onRemove }: {
  label: string; index: number; length: number; disabled: boolean; onMove: (direction: number) => void; onRemove: () => void;
}) {
  return <div className="utility-row-actions">
    <Button type="button" size="icon" variant="outline" aria-label={`Move ${label} up`} disabled={disabled || index === 0} onClick={() => onMove(-1)}><ArrowUp aria-hidden="true" /></Button>
    <Button type="button" size="icon" variant="outline" aria-label={`Move ${label} down`} disabled={disabled || index === length - 1} onClick={() => onMove(1)}><ArrowDown aria-hidden="true" /></Button>
    <Button type="button" size="icon" variant="ghost" aria-label={`Remove ${label}`} disabled={disabled} onClick={onRemove}><X aria-hidden="true" /></Button>
  </div>;
}

export function PdfUtility({ operation, imageSource }: { operation: PdfOperation; imageSource?: ImageSource }) {
  const [sources, setSources] = useState<Source[]>([]);
  const [pages, setPages] = useState<number[]>([]);
  const [paperSize, setPaperSize] = useState<'a4' | 'letter'>('a4');
  const [range, setRange] = useState('');
  const [separate, setSeparate] = useState(false);
  const [draft, setDraft] = useState(defaultNote);
  const [notes, setNotes] = useState<(PdfNote & { id: string })[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [previewPage, setPreviewPage] = useState(0);
  const lock = useRef(false);

  const images = operation === 'create';
  const multiple = images || operation === 'merge';
  const supportedImages = imageSource ? [imageSource] : sourceFormats;
  const source = sources[0];
  const previewSource = sources.find(({ id }) => id === previewId) ?? source;
  const selectedPage = operation === 'edit' ? draft.page : Math.min(previewPage, (previewSource?.count ?? 1) - 1);
  const toImage = operation === 'png' || operation === 'jpeg';
  const canSave = sources.length >= (operation === 'merge' ? 2 : 1)
    && (operation !== 'organize' || pages.length > 0)
    && (operation !== 'edit' || notes.length > 0)
    && (operation !== 'split' || separate || range.trim().length > 0);

  async function run(work: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setStatus('');
    try { await work(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'The operation could not finish.'); }
    finally { lock.current = false; setBusy(false); }
  }

  function add(files: File[]) {
    void run(async () => {
      const available = multiple ? maxFiles - sources.length : 1;
      const next: Source[] = [];
      const failures: string[] = [];
      if (files.length > available) failures.push(multiple ? `Add up to ${maxFiles} files per batch.` : 'This tool opens one PDF at a time.');
      const imageDecoder = images ? await import('@/lib/image-converter') : null;
      const pdf = images ? null : await import('@/lib/pdf-tools');
      let total = multiple ? sources.reduce((bytes, { file }) => bytes + file.size, 0) : 0;
      for (const file of files.slice(0, available)) {
        if (total + file.size > maxBytes) { failures.push('Keep the combined size under 100 MB.'); break; }
        try {
          let preview: Blob | undefined;
          if (imageDecoder) {
            if (!supportedImages.some((type) => matchesImageSource(file, type))) throw new Error('Unexpected image format.');
            const bitmap = await imageDecoder.decodeUtilityImage(file);
            try { preview = await imageDecoder.imagePreview(bitmap); }
            finally { bitmap.close(); }
          }
          const count = pdf ? (await pdf.openPdf(file)).getPageCount() : 1;
          if (!count) throw new Error('Empty PDF.');
          total += file.size;
          next.push({ id: crypto.randomUUID(), file, count, preview });
        } catch {
          failures.push(`Could not open ${file.name}. ${images ? (imageSource ? `Choose a valid ${imageFormats[imageSource].label} file.` : 'Choose a supported image.') : 'Choose a readable, unlocked PDF.'}`);
        }
      }
      if (next.length) {
        if (!multiple || !previewSource) { setPreviewId(next[0].id); setPreviewPage(0); }
        setSources(multiple ? [...sources, ...next] : next);
        if (!multiple) {
          setPages(Array.from({ length: next[0].count }, (_, index) => index));
          setRange(''); setNotes([]); setDraft(defaultNote);
        }
      }
      if (failures.length) setError(failures.join(' '));
    });
  }

  function save() {
    void run(async () => {
      const { openPdf, imagesToPdf, copyPdfPages, annotatePdf, parsePageList, pdfBlob } = await import('@/lib/pdf-tools');
      if (operation === 'png' || operation === 'jpeg') {
        const loading = await loadPdfPreview(source.file);
        try {
          const doc = await loading.promise;
          const selected = range.trim() ? parsePageList(range, doc.numPages) : Array.from({ length: doc.numPages }, (_, index) => index);
          const results: { name: string; blob: Blob }[] = [];
          for (const index of selected) {
            setStatus(`Rendering page ${index + 1}…`);
            const name = `page-${String(index + 1).padStart(3, '0')}.${operation === 'png' ? 'png' : 'jpg'}`;
            results.push({ name, blob: await renderPdfImage(await doc.getPage(index + 1), operation) });
          }
          if (results.length === 1) download(results[0].blob, results[0].name);
          else await downloadZip(results, 'chromalab-pdf-images.zip');
        } finally { await loading.destroy(); }
      } else if (images) {
        download(await pdfBlob(await imagesToPdf(sources.map(({ file }) => file), paperSize)), 'chromalab-images.pdf');
      } else if (operation === 'merge') {
        const documents = await Promise.all(sources.map(({ file }) => openPdf(file)));
        download(await pdfBlob(await copyPdfPages(documents.map((document) => ({ document, pages: document.getPageIndices() })))), 'chromalab-merged.pdf');
      } else if (operation === 'edit') {
        download(await pdfBlob(await annotatePdf(source.file, notes)), 'chromalab-annotated.pdf');
      } else {
        const document = await openPdf(source.file);
        if (operation === 'split' && separate) {
          const entries: { name: string; blob: Blob }[] = [];
          for (const page of document.getPageIndices()) {
            entries.push({ name: `page-${String(page + 1).padStart(3, '0')}.pdf`, blob: await pdfBlob(await copyPdfPages([{ document, pages: [page] }])) });
          }
          await downloadZip(entries, 'chromalab-pdf-pages.zip');
        } else {
          const selected = operation === 'organize' ? pages : parsePageList(range, document.getPageCount());
          download(await pdfBlob(await copyPdfPages([{ document, pages: selected }])), operation === 'organize' ? 'chromalab-reordered.pdf' : 'chromalab-extracted.pdf');
        }
      }
      setStatus('Your download is ready.');
    });
  }

  const documentPreview = previewSource && <section className="utility-document-preview" aria-label={images ? 'Image preview' : 'Document preview'}>
      <header>
        <div><h3>{images ? 'Image preview' : 'Document preview'}</h3><p>{previewSource.file.name}</p></div>
        {operation !== 'edit' && !images && <div className="utility-actions">
          <Button type="button" variant="outline" aria-label="Previous preview page" disabled={selectedPage <= 0} onClick={() => setPreviewPage(selectedPage - 1)}>Previous</Button>
          <span>Page {selectedPage + 1} of {previewSource.count}</span>
          <Button type="button" variant="outline" aria-label="Next preview page" disabled={selectedPage + 1 >= previewSource.count} onClick={() => setPreviewPage(selectedPage + 1)}>Next</Button>
        </div>}
      </header>
      {previewSource.preview ? <div className="utility-document-image"><LocalImagePreview file={previewSource.preview} alt={`Preview of ${previewSource.file.name}`} /></div>
        : <PdfPagePreview file={previewSource.file} page={selectedPage} overlays={operation === 'edit' ? [...notes, draft] : undefined} />}
    </section>;

  return <div className="utility-workspace" aria-busy={busy}>
    <ToolFilePicker accept={images ? imagePickerAccept(imageSource) : '.pdf,application/pdf'} multiple={multiple} disabled={busy}
      label={images ? 'Drop your images here' : multiple ? 'Drop PDF files here' : 'Drop a PDF here'}
      hint={images ? `${imageSource ? imageFormats[imageSource].label : 'Supported image formats'} · up to 20 images and 100 MB total` : `Unlocked PDFs · ${multiple ? 'up to 20 files and 100 MB total' : 'up to 100 MB'}`} onPick={add} />
    {sources.length > 0 && <ul className="utility-results" aria-label="Selected files">
      {sources.map(({ id, file, count, preview }, index) => <li key={id}>
        {preview && <button type="button" className="utility-thumbnail" aria-label={`Preview ${file.name}`} aria-pressed={previewSource?.id === id}
          onClick={() => { setPreviewId(id); setPreviewPage(0); }}><LocalImagePreview file={preview} alt="" /></button>}
        <div className="utility-result-identity"><strong>{file.name}</strong><p>{images ? `Image ${index + 1}` : `${count} ${count === 1 ? 'page' : 'pages'}`}</p></div>
        {!images && multiple && <Button type="button" variant="outline" aria-pressed={previewSource?.id === id} onClick={() => { setPreviewId(id); setPreviewPage(0); }}>Preview</Button>}
        {multiple && <QueueButtons label={file.name} index={index} length={sources.length} disabled={busy}
          onMove={(direction) => setSources(move(sources, index, direction))} onRemove={() => setSources(sources.filter((entry) => entry.id !== id))} />}
      </li>)}
    </ul>}
    {operation !== 'edit' && documentPreview}
    {images && <div className="utility-field"><span>Page size</span><FieldSelect label="Page size" value={paperSize} onChange={setPaperSize} options={paper} disabled={busy} /></div>}
    {source && toImage && <label className="utility-field">Pages to convert
      <input className="app-text-input" placeholder="All pages, or enter 1-3, 7" value={range} maxLength={500} onChange={(event) => setRange(event.target.value)} disabled={busy} />
    </label>}
    {source && operation === 'split' && <div className="utility-controls">
      <label className="utility-field">Pages to extract
        <input className="app-text-input" placeholder="1-3, 7" value={range} maxLength={500} onChange={(event) => setRange(event.target.value)} disabled={busy || separate} />
      </label>
      <label className="utility-check"><input type="checkbox" checked={separate} onChange={(event) => setSeparate(event.target.checked)} disabled={busy} /> Download each page in a ZIP</label>
    </div>}
    {source && operation === 'organize' && <>
      <div className="utility-actions">
        <p>{pages.length} of {source.count} pages selected</p>
        <Button type="button" variant="outline" disabled={busy} onClick={() => setPages(Array.from({ length: source.count }, (_, index) => index))}>Restore original order</Button>
      </div>
      <ol className="utility-results utility-pages" aria-label="Page order">{pages.map((page, index) => <li key={page}>
        <div className="utility-result-identity"><strong>Page {page + 1}</strong><p>Position {index + 1}</p></div>
        <Button type="button" variant="outline" aria-pressed={selectedPage === page} onClick={() => setPreviewPage(page)}>Preview</Button>
        <QueueButtons label={`page ${page + 1}`} index={index} length={pages.length} disabled={busy}
          onMove={(direction) => setPages(move(pages, index, direction))} onRemove={() => setPages(pages.filter((value) => value !== page))} />
      </li>)}</ol>
    </>}
    {source && operation === 'edit' && <div className="pdf-note-editor">
      <div className="pdf-note-fields">
        <label className="utility-field">Annotation text
          <input className="app-text-input" maxLength={160} value={draft.text} disabled={busy} onChange={(event) => setDraft({ ...draft, text: event.target.value })} />
        </label>
        <div className="utility-controls">
          <label className="utility-field">Page
            <input className="app-text-input" type="number" min="1" max={source.count} value={draft.page + 1}
              onChange={(event) => setDraft({ ...draft, page: Math.max(0, Math.min(source.count - 1, Math.trunc(Number(event.target.value)) - 1)) })} disabled={busy} />
          </label>
          <label className="utility-field">Text size <output>{draft.size} pt</output>
            <input type="range" min="8" max="48" value={draft.size} disabled={busy} onChange={(event) => setDraft({ ...draft, size: Number(event.target.value) })} />
          </label>
          <label className="utility-field">Left position <output>{draft.left}%</output>
            <input type="range" min="0" max="100" value={draft.left} disabled={busy} onChange={(event) => setDraft({ ...draft, left: Number(event.target.value) })} />
          </label>
          <label className="utility-field">Top position <output>{draft.top}%</output>
            <input type="range" min="0" max="100" value={draft.top} disabled={busy} onChange={(event) => setDraft({ ...draft, top: Number(event.target.value) })} />
          </label>
        </div>
        <Button type="button" variant="outline" disabled={busy || !draft.text.trim() || !Number.isInteger(draft.page) || notes.length >= 100} onClick={() => {
          setNotes([...notes, { ...draft, id: crypto.randomUUID(), text: draft.text.trim() }]);
          setDraft({ ...draft, text: '' });
        }}><Plus aria-hidden="true" /> Add annotation</Button>
      </div>
      {documentPreview}
    </div>}
    {notes.length > 0 && <ul className="utility-results" aria-label="Annotations">
      {notes.map((note) => <li key={note.id}>
        <div><strong>{note.text}</strong><p>Page {note.page + 1}</p></div>
        <Button type="button" size="icon" variant="ghost" aria-label={`Remove annotation ${note.text}`} disabled={busy}
          onClick={() => setNotes(notes.filter(({ id }) => id !== note.id))}><X aria-hidden="true" /></Button>
      </li>)}
    </ul>}
    <Button type="button" className="site-cta utility-submit" disabled={busy || !canSave} onClick={save}>
      <Download aria-hidden="true" />{busy ? 'Processing…' : operation === 'split' && separate ? 'Download ZIP' : actionLabels[operation]}
    </Button>
    <p role="status" className="text-sm text-fg-2">{status}</p>
    {error && <p role="alert" className="app-field-error">{error}</p>}
  </div>;
}
