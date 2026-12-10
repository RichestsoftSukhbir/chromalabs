'use client';

import { useRef, useState } from 'react';
import { Download, ImagePlus, Maximize2, X } from 'lucide-react';
import { download, MAX_FILE_BYTES } from '@/lib/editor-actions';
import { convertImage, decodeUtilityImage, imagePreview } from '@/lib/image-converter';
import { formatOptions, imageFormats, imagePickerAccept, inspectImageFormat, matchesImageSource, sourceFormats, type ImageOutput, type ImageSource } from '@/lib/image-formats';
import { downloadZip } from '@/lib/tool-downloads';
import { Button } from '@/components/ui/button';
import { FieldSelect } from '@/components/ui/FieldSelect';
import { RangeField } from '@/components/ui/RangeField';
import { CheckField } from '@/components/ui/CheckField';
import { ColorField, NumberBox } from '@/components/compose/Controls';
import { AppModal } from '@/components/ui/AppModal';
import { LocalImagePreview } from './LocalImagePreview';
import { ToolFilePicker } from './ToolFilePicker';

const maxFiles = 20;
const iconOptions = ['32', '48', '64', '128', '256'].map((value) => ({ value, label: `${value} × ${value}` }));
const svgSample = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400"><rect width="640" height="400" rx="35" fill="#152436"/><circle cx="320" cy="200" r="135" fill="#89c2d9"/><path d="M200 275 320 88l120 187Z" fill="#d9814a"/></svg>';
type Job = { id: string; file: File; preview: Blob };
type Result = Awaited<ReturnType<typeof convertImage>>;

function sizeLabel(bytes: number) {
  const kb = bytes / 1024;
  return kb < 1024 ? `${Math.max(1, Math.round(kb))} KB` : `${(kb / 1024).toFixed(1)} MB`;
}

export function ImageUtility({ mode, source, output: fixedFormat }: {
  mode: 'convert' | 'compress' | 'resize'; source?: ImageSource; output?: ImageOutput;
}) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [format, setFormat] = useState<ImageOutput>(fixedFormat ?? 'jpeg');
  const [quality, setQuality] = useState(82);
  const [background, setBackground] = useState('#ffffff');
  const [edge, setEdge] = useState('1600');
  const [limitSize, setLimitSize] = useState(false);
  const [iconSize, setIconSize] = useState('64');
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [outcomes, setOutcomes] = useState<Record<string, Result | string>>({});
  const locked = useRef(false);

  const fixed = mode === 'convert' && Boolean(fixedFormat);
  const maxEdge = Number(edge);
  const validEdge = Number.isInteger(maxEdge) && maxEdge >= 32 && maxEdge <= 8192;
  const activeOptions = mode === 'compress' ? formatOptions.filter(({ value }) => value === 'jpeg' || value === 'webp') : formatOptions;
  const sampleFormat = formatOptions.find(({ value }) => value === source)?.value;
  const canSample = !source || source === 'svg' || source === 'jfif' || Boolean(sampleFormat);
  const useEdge = (mode === 'resize' || limitSize) && format !== 'ico';
  const completed = jobs.flatMap(({ id }) => typeof outcomes[id] === 'object' ? [outcomes[id]] : []);
  const selectedPreview = jobs.find(({ id }) => id === previewId);
  const previewResult = selectedPreview ? outcomes[selectedPreview.id] : undefined;

  function clearResults() { setOutcomes({}); setStatus(''); setError(''); }

  async function run(task: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try { await task(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'The operation could not finish.'); }
    finally { locked.current = false; setBusy(false); }
  }

  async function pick(files: File[]) {
    const accepted: Job[] = [];
    const problems: string[] = [];
    for (const file of files) {
      if (jobs.length + accepted.length >= maxFiles) { problems.push(`Add up to ${maxFiles} images per batch.`); break; }
      if (source ? !matchesImageSource(file, source) : !sourceFormats.some((format) => matchesImageSource(file, format))) {
        problems.push(`${file.name}: choose ${source ? `a ${imageFormats[source].label}` : 'a supported image'} file.`);
        continue;
      }
      if (file.size > MAX_FILE_BYTES) { problems.push(`${file.name} is over 250 MB.`); continue; }
      try {
        const bitmap = await decodeUtilityImage(file);
        try { accepted.push({ id: crypto.randomUUID(), file, preview: await imagePreview(bitmap) }); }
        finally { bitmap.close(); }
      } catch (failure) {
        problems.push(`${file.name}: ${failure instanceof Error ? failure.message : 'This image could not be opened.'}`);
      }
    }
    setJobs([...jobs, ...accepted]);
    if (accepted.length) setStatus(`${jobs.length + accepted.length} images selected.`);
    setError(problems.join(' '));
  }

  function makeOutputs() {
    void run(async () => {
      setOutcomes({});
      const next: Record<string, Result | string> = {};
      let success = 0;
      for (const [index, { id, file }] of jobs.entries()) {
        setStatus(`Processing image ${index + 1} of ${jobs.length}…`);
        try {
          next[id] = await convertImage(file, { output: format, quality, background, edge: useEdge ? maxEdge : undefined, iconSize: Number(iconSize) });
          success++;
        } catch (failure) {
          next[id] = failure instanceof Error ? failure.message : 'This file could not be converted.';
        }
      }
      setOutcomes(next);
      setStatus(`${success} of ${jobs.length} images ready to download.`);
    });
  }

  function sample() {
    void run(async () => {
      if (source === 'svg') { await pick([new File([svgSample], 'sample.svg', { type: 'image/svg+xml' })]); return; }
      const response = await fetch('/samples/red-rocks.jpg');
      if (!response.ok) throw new Error('The sample image is unavailable.');
      const original = new File([await response.blob()], source === 'jfif' ? 'red-rocks.jfif' : 'red-rocks.jpg', { type: 'image/jpeg' });
      if (!sampleFormat || sampleFormat === 'jpeg') { await pick([original]); return; }
      const result = await convertImage(original, { output: sampleFormat, quality: 90, background, edge: 1200, iconSize: 128 });
      await pick([new File([result.blob], result.name, { type: result.blob.type })]);
    });
  }

  function remove(id: string) {
    setJobs(jobs.filter((job) => job.id !== id));
    setOutcomes((previous) => Object.fromEntries(Object.entries(previous).filter(([key]) => key !== id)));
    setStatus('');
  }

  return (
    <div className="utility-workspace" aria-busy={busy}>
      <ToolFilePicker accept={imagePickerAccept(source)} multiple disabled={busy}
        label={source ? `Drop ${inspectImageFormat(source).label} files here` : 'Drop your images here'} hint={`Up to ${maxFiles} images per batch · processed on this device`} onPick={(files) => void run(() => pick(files))} />
      {canSample && <Button type="button" variant="ghost" className="utility-sample" onClick={sample} disabled={busy || jobs.length >= maxFiles}>
        <ImagePlus aria-hidden="true" /> Try a sample image
      </Button>}
      <div className="utility-controls">
        {fixed ? <div className="utility-field"><span>Output format</span><strong>{imageFormats[format].label}</strong></div>
          : <div className="utility-field"><span>Output format</span><FieldSelect label="Output format" value={format} options={activeOptions} disabled={busy}
              onChange={(next) => { setFormat(next); clearResults(); }} /></div>}
        {mode === 'convert' && format !== 'ico' && <CheckField label="Resize output" checked={limitSize} disabled={busy}
          onChange={(next) => { setLimitSize(next); clearResults(); }} />}
        {format === 'ico' && <div className="utility-field"><span>Icon size</span><FieldSelect label="Icon size" value={iconSize} options={iconOptions} disabled={busy}
          onChange={(next) => { setIconSize(next); clearResults(); }} /></div>}
        {useEdge && <div className="utility-field">
          <NumberBox label="Longest edge" suffix="px" width={110} min={32} max={8192} value={Number(edge) || 32} disabled={busy}
            onChange={(v) => { setEdge(String(Math.round(v))); clearResults(); }} />
        </div>}
        {(format === 'jpeg' || format === 'webp') && <RangeField label="Quality" min={30} max={100} value={quality} suffix="%" disabled={busy}
          onChange={(next) => { setQuality(next); clearResults(); }} />}
        {(format === 'jpeg' || format === 'bmp') && <div className="utility-field">
          <ColorField label="Transparency background" value={background} onChange={(c) => { setBackground(c); clearResults(); }} />
        </div>}
      </div>
      {useEdge && !validEdge && <p role="alert" className="app-field-error">Enter a whole number from 32 to 8,192.</p>}
      {jobs.length > 0 && <ul className="utility-results" aria-label="Selected images">{jobs.map(({ id, file, preview }) => {
        const result = outcomes[id];
        return <li key={id}>
          <button className="utility-thumbnail" type="button" aria-label={`Preview ${file.name}`} onClick={() => setPreviewId(id)}>
            <LocalImagePreview file={typeof result === 'object' ? result.preview : preview} alt="" /><Maximize2 aria-hidden="true" size={13} />
          </button>
          <div className="utility-result-identity"><strong>{file.name}</strong><p>{typeof result === 'object'
            ? `${result.width} × ${result.height} px · ${sizeLabel(file.size)} → ${sizeLabel(result.blob.size)}${mode === 'compress' && result.blob.size >= file.size ? ' · file did not shrink' : ''}`
            : typeof result === 'string' ? result : sizeLabel(file.size)}</p></div>
          <div className="utility-row-actions">
            {typeof result === 'object' && <Button type="button" variant="outline" aria-label={`Download ${result.name}`} onClick={() => download(result.blob, result.name)}><Download aria-hidden="true" /></Button>}
            <Button type="button" variant="ghost" aria-label={`Remove ${file.name}`} disabled={busy} onClick={() => remove(id)}><X aria-hidden="true" /></Button>
          </div>
        </li>;
      })}</ul>}
      <div className="utility-actions">
        <Button type="button" className="site-cta" onClick={makeOutputs} disabled={busy || jobs.length === 0 || (useEdge && !validEdge)}>
          {mode === 'compress' ? 'Compress images' : mode === 'resize' ? 'Resize images' : 'Convert images'}
        </Button>
        {completed.length > 1 && <Button type="button" variant="outline" className="site-cta" disabled={busy} onClick={() => void run(() => downloadZip(completed, 'chromalab-images.zip'))}>
          <Download aria-hidden="true" /> Download ZIP
        </Button>}
      </div>
      <p role="status" className="text-sm text-fg-2">{status}</p>
      {error && <p role="alert" className="app-field-error">{error}</p>}
      <AppModal open={Boolean(selectedPreview)} heading="Image preview" onClose={() => setPreviewId(null)}>
        {selectedPreview && <div className="utility-image-comparison" data-clarity-mask="True">
          <figure><LocalImagePreview file={selectedPreview.preview} alt="Original image" /><figcaption>Original</figcaption></figure>
          {typeof previewResult === 'object' && <figure><LocalImagePreview file={previewResult.preview} alt="Converted image" /><figcaption>{imageFormats[format].label} output</figcaption></figure>}
        </div>}
      </AppModal>
    </div>
  );
}
