'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { AppModal } from '@/components/ui/AppModal';
import { Icon } from '@/components/ui/Icon';
import { ProBadge } from '@/components/ui/ProGate';
import { toast } from '@/components/ui/Toast';
import { download, slug } from '@/lib/editor-actions';
import * as A from '@/lib/compose/actions';
import * as AI from '@/lib/compose/ai-actions';
import { FILTERS, defaultAdjustment, labelOf, runFilter, type Adjustment } from '@/lib/compose/adjust';
import { activeLayer, ctx2d, isRaster, makeCanvas, replaceLayer, type Doc, type Styles } from '@/lib/compose/doc';
import { decodeToCanvas } from '@/lib/compose/files';
import { FORMATS, encode, exportLayers, fmtSize, type ExportSettings, type FormatId } from '@/lib/compose/encode';
import { useCompose } from '@/lib/compose/store';
import { useComposeUI, type DialogId } from '@/lib/compose/ui';
import { AdjustControls } from './Panels';
import { Check, ColorField, NumberBox, Select, Slider } from './Controls';
import { NewDocDialog } from './NewDocDialog';
import { closeDocument, saveProjectFile, savePsd } from '@/lib/compose/save';

const S = () => useCompose.getState();
const close = () => { S().setOv({}); useComposeUI.getState().setDialog(null); };

function Panel({ title, children, onOk, onCancel = close, ok = 'OK', busy, wide, pro }: { title: string; children: ReactNode; onOk?: () => void; onCancel?: () => void; ok?: string; busy?: boolean; wide?: boolean; pro?: boolean }) {
  return (
    <AppModal open onClose={onCancel} heading={<>{title}{pro && <> <ProBadge /></>}</>} className={`cx-dialog${wide ? ' is-wide' : ''}`}>
      <form className="app-modal-form cx-dialog-body" noValidate onSubmit={(e) => { e.preventDefault(); if (!busy) onOk?.(); }}>
        {children}
        {onOk && (
          <footer className="app-modal-actions cx-dialog-foot">
            <button type="button" className="btn btn-quiet" onClick={onCancel}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>{ok}</button>
          </footer>
        )}
      </form>
    </AppModal>
  );
}

function Field({ label, value, min, max, step = 1, suffix, onChange }: { label: string; value: number; min: number; max: number; step?: number; suffix?: string; onChange: (v: number) => void }) {
  const digits = step < 1 ? Math.min(3, String(step).split('.')[1]?.length ?? 2) : 0;
  return <Slider label={suffix ? `${label} (${suffix})` : label} ariaLabel={label} value={value} min={min} max={max} step={step} digits={digits}
    def={min < 0 ? 0 : min} signed={min < 0} track={min < 0 ? 'center' : 'start'} onChange={onChange} />;
}

/** Debounced live preview while a dialog is open. */
function usePreview(run: () => void, deps: unknown[], enabled = true) {
  useEffect(() => {
    if (!enabled) { S().setOv({}); return; }
    const t = setTimeout(run, 180);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, enabled]);
}

function FilterDialog({ filter }: { filter: (typeof FILTERS)[number] }) {
  const [values, setValues] = useState(() => Object.fromEntries(filter.params.map((p) => [p.key, S().lastFilter?.id === filter.id ? S().lastFilter!.values[p.key] ?? p.def : p.def])));
  const [preview, setPreview] = useState(true);
  usePreview(() => A.filterPixels(filter.id, filter.label, values, true), [values], preview);
  return (
    <Panel title={filter.label} onOk={() => { A.filterPixels(filter.id, filter.label, values); close(); }}>
      {filter.params.map((p) => p.key === 'mono'
        ? <Check key={p.key} label={p.label} checked={!!values[p.key]} onChange={(c) => setValues({ ...values, [p.key]: c ? 1 : 0 })} />
        : <Field key={p.key} label={p.label} value={values[p.key]} min={p.min} max={p.max} step={p.step} suffix={p.unit} onChange={(v) => setValues({ ...values, [p.key]: v })} />)}
      {!filter.params.length && <p className="muted">Applies to the active layer{S().doc?.selection ? ', inside the selection' : ''}.</p>}
      <Check label="Preview" checked={preview} onChange={setPreview} />
    </Panel>
  );
}

function AdjustDialog({ kind }: { kind: Adjustment['kind'] }) {
  const [a, setA] = useState<Adjustment>(() => defaultAdjustment(kind));
  usePreview(() => A.adjustPixels(a, true), [a]);
  return (
    <Panel title={labelOf(kind)} onOk={() => { A.adjustPixels(a); close(); }}>
      <AdjustControls value={a} onChange={setA} onEnd={() => {}} />
      <p className="muted cx-note">Changes the layer&apos;s pixels. For an editable version use Layer, New adjustment layer.</p>
    </Panel>
  );
}

function ExportDialog() {
  const doc = S().doc!;
  const [st, setSt] = useState<ExportSettings>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('chromalab.compose.export') ?? '{}') as Partial<ExportSettings>;
      return { format: 'jpeg', quality: 90, resample: 'high', transparent: true, matte: '#ffffff', colors: 256, ...saved, width: doc.width, height: doc.height };
    } catch { return { format: 'jpeg', quality: 90, resample: 'high', transparent: true, matte: '#ffffff', colors: 256, width: doc.width, height: doc.height }; }
  });
  const [lock, setLock] = useState(true);
  const [result, setResult] = useState<{ blob: Blob; url: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(slug(doc.name));
  const f = FORMATS.find((x) => x.id === st.format)!;
  const set = (p: Partial<ExportSettings>) => setSt((o) => ({ ...o, ...p }));
  const scale = Math.round((st.width / doc.width) * 100);
  const viewable = !['tiff', 'pdf', 'psd'].includes(st.format);
  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(async () => {
      setBusy(true); setError('');
      try {
        const blob = await encode(doc, st);
        if (cancelled) return;
        setResult((old) => { if (old) URL.revokeObjectURL(old.url); return { blob, url: URL.createObjectURL(blob) }; });
      } catch (e) { if (!cancelled) setError(e instanceof Error ? e.message : 'Could not encode.'); }
      finally { if (!cancelled) setBusy(false); }
    }, 350);
    return () => { cancelled = true; clearTimeout(t); };
  }, [doc, st]);
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);
  const save = () => {
    if (!result) return;
    localStorage.setItem('chromalab.compose.export', JSON.stringify({ format: st.format, quality: st.quality, resample: st.resample, transparent: st.transparent, matte: st.matte, colors: st.colors }));
    download(result.blob, `${name || 'export'}.${f.ext}`);
    close();
  };
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) close(); }}>
      <Dialog.Portal>
      <Dialog.Backdrop className="app-modal-backdrop" />
      <Dialog.Popup className="app-modal cx-exportdlg" data-app-modal>
        <div className="cx-export-preview">
          {result && viewable
            // eslint-disable-next-line @next/next/no-img-element -- the encoded export itself
            ? <img src={result.url} alt="Export preview" />
            : <div className="cx-export-placeholder"><Icon name="fileImage" size={32} /><span>{f.label} files have no browser preview. The image is exported as shown in the document.</span></div>}
          <div className="cx-export-meta mono">
            <span>{f.label}</span><span>{st.width} × {st.height} px</span>
            <span>{busy ? 'Encoding…' : result ? fmtSize(result.blob.size) : ''}</span>
          </div>
        </div>
        <form className="cx-export-side" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <header className="app-modal-header cx-dialog-head"><Dialog.Title>Export as</Dialog.Title><Dialog.Close className="icon-btn cx-dialog-x" aria-label="Close export"><Icon name="x" size={16} /></Dialog.Close></header>
          <div className="cx-export-body">
            <label className="cx-text-field"><span>File name</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
            <fieldset className="cx-fieldset"><legend>File settings</legend>
              <label className="cx-choice"><span>Format</span>
                <Select label="Format" value={st.format} options={FORMATS.map((x) => ({ value: x.id, label: x.label }))} onChange={(v) => set({ format: v as FormatId })} />
              </label>
              <p className="cx-note muted">{f.note}</p>
              {f.quality && <Field label="Quality" value={st.quality} min={1} max={100} suffix="%" onChange={(v) => set({ quality: v })} />}
              {f.id === 'gif' && <Field label="Colors" value={st.colors} min={2} max={256} onChange={(v) => set({ colors: v })} />}
              {f.alpha && f.id !== 'psd' && <Check label="Transparency" checked={st.transparent} onChange={(c) => set({ transparent: c })} />}
              {(!f.alpha || !st.transparent) && f.id !== 'psd' && <ColorField label="Matte" value={st.matte} onChange={(c) => set({ matte: c })} />}
            </fieldset>
            {f.id !== 'psd' && <fieldset className="cx-fieldset"><legend>Image size</legend>
              <div className="cx-row">
                <NumberBox label="Width" suffix="px" width={96} min={1} max={20000} value={st.width} onChange={(w) => set({ width: w, height: lock ? Math.max(1, Math.round(w * doc.height / doc.width)) : st.height })} />
                <NumberBox label="Height" suffix="px" width={96} min={1} max={20000} value={st.height} onChange={(h) => set({ height: h, width: lock ? Math.max(1, Math.round(h * doc.width / doc.height)) : st.width })} />
              </div>
              <Check label="Keep proportions" checked={lock} onChange={setLock} />
              <div className="cx-row">
                {[25, 50, 100, 200].map((k) => <button key={k} type="button" className={`btn btn-sm ${scale === k ? 'btn-secondary' : 'btn-quiet'}`} onClick={() => set({ width: Math.round(doc.width * k / 100), height: Math.round(doc.height * k / 100) })}>{k}%</button>)}
              </div>
              <label className="cx-choice"><span>Resample</span>
                <Select label="Resample" value={st.resample} onChange={(v) => set({ resample: v })}
                  options={[{ value: 'high', label: 'Bicubic (smooth)' }, { value: 'medium', label: 'Bilinear' }, { value: 'low', label: 'Nearest (hard edges)' }] as { value: ExportSettings['resample']; label: string }[]} />
              </label>
            </fieldset>}
            {error && <p className="cx-warn" role="alert">{error}</p>}
          </div>
          <footer className="cx-dialog-foot cx-export-foot">
            <button type="button" className="btn btn-quiet" onClick={() => { close(); dlg({ id: 'exportLayers' }); }}>Layers to files…</button>
            <span className="cx-grow" />
            <button type="button" className="btn btn-quiet" onClick={close}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={!result || busy}>Export</button>
          </footer>
        </form>
      </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function ExportLayersDialog() {
  const doc = S().doc!;
  const [visibleOnly, setVisible] = useState(true), [trim, setTrim] = useState(false), [busy, setBusy] = useState(false);
  return (
    <Panel title="Export layers to files" ok={busy ? 'Exporting…' : 'Export ZIP'} busy={busy} onOk={async () => {
      setBusy(true);
      try { download(await exportLayers(doc, { visibleOnly, trim }), `${slug(doc.name)}-layers.zip`); close(); }
      catch (e) { toast(e instanceof Error ? e.message : 'Export failed'); }
      finally { setBusy(false); }
    }}>
      <p className="muted">Each layer becomes its own PNG with transparency, numbered from the top.</p>
      <Check label="Visible layers only" checked={visibleOnly} onChange={setVisible} />
      <Check label="Trim each layer to its content" checked={trim} onChange={setTrim} />
    </Panel>
  );
}

const dlg = (d: DialogId) => useComposeUI.getState().setDialog(d);

function ImageSizeDialog({ canvas }: { canvas: boolean }) {
  const doc = S().doc!;
  const [w, setW] = useState(doc.width), [h, setH] = useState(doc.height);
  const [lock, setLock] = useState(!canvas);
  const [anchor, setAnchor] = useState<[number, number]>([0.5, 0.5]);
  const setWidth = (v: number) => { setW(v); if (lock) setH(Math.max(1, Math.round(v * doc.height / doc.width))); };
  const setHeight = (v: number) => { setH(v); if (lock) setW(Math.max(1, Math.round(v * doc.width / doc.height))); };
  const tooBig = w > 10000 || h > 10000 || w * h > 50_000_000;
  return (
    <Panel title={canvas ? 'Canvas size' : 'Image size'} onOk={() => { if (tooBig) return; if (canvas) A.canvasSize(w, h, anchor); else A.imageSize(w, h); close(); }}>
      <p className="mono muted">Now {doc.width} × {doc.height} px</p>
      <div className="cx-row">
        <NumberBox label="Width" suffix="px" width={96} min={1} max={10000} value={w} onChange={setWidth} />
        <NumberBox label="Height" suffix="px" width={96} min={1} max={10000} value={h} onChange={setHeight} />
      </div>
      <Check label="Constrain proportions" checked={lock} onChange={setLock} />
      {canvas && (
        <div className="cx-anchor" role="radiogroup" aria-label="Anchor">
          {[0, 0.5, 1].flatMap((y) => [0, 0.5, 1].map((x) => (
            <button key={`${x}${y}`} type="button" role="radio" aria-checked={anchor[0] === x && anchor[1] === y} aria-label={`Anchor ${y === 0 ? 'top' : y === 1 ? 'bottom' : 'middle'} ${x === 0 ? 'left' : x === 1 ? 'right' : 'center'}`} onClick={() => setAnchor([x, y])} />
          )))}
        </div>
      )}
      {tooBig && <p className="cx-warn">That is over the 50 megapixel limit.</p>}
    </Panel>
  );
}

function ModifyDialog({ kind }: { kind: 'expand' | 'contract' | 'feather' | 'border' | 'smooth' }) {
  const [v, setV] = useState(kind === 'feather' ? 8 : 4);
  const label = { expand: 'Expand by', contract: 'Contract by', feather: 'Feather radius', border: 'Width', smooth: 'Sample radius' }[kind];
  return (
    <Panel title={`${kind[0].toUpperCase()}${kind.slice(1)} selection`} onOk={() => { A.modifySelection(kind, v); close(); }}>
      <Field label={label} value={v} min={1} max={500} suffix="px" onChange={setV} />
    </Panel>
  );
}

function ColorRangeDialog() {
  const [color, setColor] = useState(S().fg);
  const [fuzz, setFuzz] = useState(40);
  const [mode, setMode] = useState<'new' | 'add' | 'subtract'>('new');
  const rgb = (): [number, number, number] => { const v = parseInt(color.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
  return (
    <Panel title="Color range" onOk={() => { A.setSelection(A.colorRangeSelection(rgb(), fuzz), 'Color range', mode); close(); }}>
      <div className="cx-row">
        <ColorField label="Sampled color" value={color} onChange={setColor} />
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => setColor(S().fg)}><Icon name="pipette" size={14} />Use foreground</button>
      </div>
      <p className="muted cx-note">Tip: pick the color with the Eyedropper (I) first, then use foreground.</p>
      <Field label="Fuzziness" value={fuzz} min={1} max={200} onChange={setFuzz} />
      <label className="cx-choice"><span>Mode</span>
        <Select label="Selection mode" value={mode} onChange={setMode} options={[{ value: 'new', label: 'New selection' }, { value: 'add', label: 'Add to selection' }, { value: 'subtract', label: 'Subtract from selection' }] as { value: typeof mode; label: string }[]} />
      </label>
    </Panel>
  );
}

function FillDialog() {
  const [what, setWhat] = useState<A.FillWith>(S().doc?.selection ? 'content-aware' : 'foreground');
  const [op, setOp] = useState(100);
  return (
    <Panel title="Fill" onOk={async () => {
      if (what === 'content-aware') { const { requirePro } = await import('@/components/ui/ProGate'); if (!(await requirePro('contentAware'))) return; }
      close(); await A.fill(what, op);
    }}>
      <label className="cx-choice"><span>Contents</span>
        <Select label="Contents" value={what} onChange={setWhat} options={[
          { value: 'foreground', label: 'Foreground color' }, { value: 'background', label: 'Background color' }, { value: 'content-aware', label: 'Content-aware (Pro)' },
          { value: 'black', label: 'Black' }, { value: 'gray', label: '50% gray' }, { value: 'white', label: 'White' },
        ] as { value: A.FillWith; label: string }[]} />
      </label>
      {what !== 'content-aware' && <Field label="Opacity" value={op} min={1} max={100} suffix="%" onChange={setOp} />}
    </Panel>
  );
}

function StrokeDialog() {
  const [w, setW] = useState(4), [color, setColor] = useState(S().fg);
  const [pos, setPos] = useState<'inside' | 'center' | 'outside'>('center');
  return (
    <Panel title="Stroke selection" onOk={() => { A.strokeSelection(w, color, pos); close(); }}>
      <Field label="Width" value={w} min={1} max={250} suffix="px" onChange={setW} />
      <ColorField label="Color" value={color} onChange={setColor} />
      <label className="cx-choice"><span>Location</span>
        <Select label="Location" value={pos} onChange={setPos} options={[{ value: 'inside', label: 'Inside' }, { value: 'center', label: 'Center' }, { value: 'outside', label: 'Outside' }] as { value: typeof pos; label: string }[]} />
      </label>
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// smart tools

const SKIES = [
  { id: 'clear', label: 'Clear blue', top: '#2f6fc4', bottom: '#b9d8f2', clouds: 0.15 },
  { id: 'clouds', label: 'Blue with clouds', top: '#3a76c2', bottom: '#cfe3f4', clouds: 0.7 },
  { id: 'golden', label: 'Golden hour', top: '#5f86c4', bottom: '#f3c27f', clouds: 0.35 },
  { id: 'sunset', label: 'Sunset', top: '#3b3f86', bottom: '#f08a4b', clouds: 0.45 },
  { id: 'dusk', label: 'Blue hour', top: '#141d45', bottom: '#5e6ea8', clouds: 0.2 },
  { id: 'overcast', label: 'Soft overcast', top: '#8e98a3', bottom: '#d9dde1', clouds: 0.8 },
] as const;

export function makeSky(id: string, w = 1600, h = 900): HTMLCanvasElement {
  const sky = SKIES.find((s) => s.id === id) ?? SKIES[1];
  const c = makeCanvas(w, h), g = ctx2d(c);
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, sky.top); grad.addColorStop(1, sky.bottom);
  g.fillStyle = grad; g.fillRect(0, 0, w, h);
  if (sky.clouds > 0) {
    const noise = runFilter('clouds', new Uint8ClampedArray(w * h * 4), w, h, { scale: 45 }, id.length * 977);
    const cl = makeCanvas(w, h), cg = ctx2d(cl), img = cg.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const v = noise[i * 4] / 255, y = Math.floor(i / w) / h;
      const a = Math.max(0, Math.min(1, (v - 0.48) * 3.2)) * sky.clouds * (1 - y * 0.35);
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 248; img.data[i * 4 + 3] = a * 255;
    }
    cg.putImageData(img, 0, 0);
    g.drawImage(cl, 0, 0);
  }
  return c;
}

function SkyDialog() {
  const [choice, setChoice] = useState<string>('clouds');
  const [file, setFile] = useState<HTMLCanvasElement | null>(null);
  const [shift, setShift] = useState(0), [edge, setEdge] = useState(6), [tone, setTone] = useState(40);
  const [busy, setBusy] = useState(false);
  return (
    <Panel title="Sky replacement" pro wide busy={busy} ok="Replace sky" onOk={async () => {
      setBusy(true);
      const sky = choice === 'file' && file ? file : makeSky(choice);
      close(); await A.skyReplace(sky, { shift, edge, tone }); setBusy(false);
    }}>
      <div className="cx-sky-grid" role="radiogroup" aria-label="Sky">
        {SKIES.map((s) => (
          <button key={s.id} type="button" role="radio" aria-checked={choice === s.id} className="cx-sky" onClick={() => setChoice(s.id)}>
            <span className="cx-sky-swatch" style={{ background: `linear-gradient(${s.top}, ${s.bottom})` }} aria-hidden="true" />{s.label}
          </button>
        ))}
        <label className={`cx-sky ${choice === 'file' ? 'is-on' : ''}`}>
          <span className="cx-sky-swatch cx-sky-file" aria-hidden="true"><Icon name="open" size={18} /></span>{file ? 'Your photo' : 'Use a photo…'}
          <input type="file" accept="image/*" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { setFile(await decodeToCanvas(f)); setChoice('file'); } catch { toast('That image could not be opened.'); } }} />
        </label>
      </div>
      <Field label="Shift sky" value={shift} min={-50} max={50} suffix="%" onChange={setShift} />
      <Field label="Edge softness" value={edge} min={0} max={60} suffix="px" onChange={setEdge} />
      <Field label="Match foreground lighting" value={tone} min={0} max={100} onChange={setTone} />
      <p className="muted cx-note">Adds a Sky layer with a mask and a lighting layer, so you can keep refining both.</p>
    </Panel>
  );
}

function MatchDialog() {
  const doc = S().doc!;
  const others = doc.layers.filter((l) => isRaster(l) && l.id !== doc.activeId);
  const [src, setSrc] = useState<string>(others[0]?.id ?? 'file');
  const [file, setFile] = useState<HTMLCanvasElement | null>(null);
  const [amount, setAmount] = useState(100), [lum, setLum] = useState(60);
  return (
    <Panel title="Match color" pro onOk={async () => { close(); await A.matchColor(src === 'file' ? { canvas: file ?? undefined } : { layerId: src }, amount, lum); }}>
      <label className="cx-choice"><span>Source</span>
        <Select label="Source" value={src} onChange={setSrc} options={[...others.map((l) => ({ value: l.id, label: `Layer: ${l.name}` })), { value: 'file', label: 'A reference photo…' }]} />
      </label>
      {src === 'file' && <label className="btn btn-secondary btn-sm cx-file-btn"><Icon name="open" size={14} />{file ? 'Reference loaded' : 'Choose reference'}<input type="file" accept="image/*" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setFile(await decodeToCanvas(f)); }} /></label>}
      <Field label="Color intensity" value={amount} min={0} max={150} suffix="%" onChange={setAmount} />
      <Field label="Luminance" value={lum} min={0} max={150} suffix="%" onChange={setLum} />
    </Panel>
  );
}

function OneSlider({ title, label, def, min, max, suffix, run, preview }: { title: string; label: string; def: number; min: number; max: number; suffix?: string; run: (v: number, preview: boolean) => Promise<void>; preview?: boolean }) {
  const [v, setV] = useState(def);
  usePreview(() => { void run(v, true); }, [v], !!preview);
  return (
    <Panel title={title} pro onOk={async () => { S().setOv({}); useComposeUI.getState().setDialog(null); await run(v, false); }}>
      <Field label={label} value={v} min={min} max={max} suffix={suffix} onChange={setV} />
    </Panel>
  );
}

function DepthDialog() {
  const [amount, setAmount] = useState(24), [auto, setAuto] = useState(true), [focus, setFocus] = useState(80), [range, setRange] = useState(18);
  usePreview(() => { void AI.aiDepthBlur(amount, auto ? null : focus, range, true); }, [amount, auto, focus, range]);
  return (
    <Panel title="AI lens blur" pro onOk={async () => { S().setOv({}); useComposeUI.getState().setDialog(null); await AI.aiDepthBlur(amount, auto ? null : focus, range); }}>
      <Field label="Blur strength" value={amount} min={2} max={80} suffix="px" onChange={setAmount} />
      <Check label="Focus on the subject (AI)" checked={auto} onChange={setAuto} />
      {!auto && <Field label="Focus distance (far to near)" value={focus} min={0} max={100} onChange={setFocus} />}
      <Field label="Focus range" value={range} min={2} max={60} onChange={setRange} />
      <p className="muted cx-note">The AI finds the subject and how far away everything is, then blurs like a fast lens: the subject stays sharp, the background melts away with distance and bright spots turn into bokeh.</p>
    </Panel>
  );
}

function FogDialog() {
  const [density, setDensity] = useState(55), [color, setColor] = useState('#d9dde2');
  usePreview(() => { void AI.aiFog(density, color, true); }, [density, color]);
  return (
    <Panel title="AI fog" pro onOk={async () => { S().setOv({}); useComposeUI.getState().setDialog(null); await AI.aiFog(density, color); }}>
      <Field label="Density" value={density} min={0} max={100} onChange={setDensity} />
      <ColorField label="Fog color" value={color} onChange={setColor} />
      <p className="muted cx-note">Haze builds up with distance, the way real fog does, using the AI&apos;s depth estimate.</p>
    </Panel>
  );
}

function RelightDialog() {
  const [angle, setAngle] = useState(135), [strength, setStrength] = useState(45), [warmth, setWarmth] = useState(20);
  usePreview(() => { void AI.aiRelight(angle, strength, warmth, true); }, [angle, strength, warmth]);
  return (
    <Panel title="AI relight" pro onOk={async () => { S().setOv({}); useComposeUI.getState().setDialog(null); await AI.aiRelight(angle, strength, warmth); }}>
      <Field label="Light direction" value={angle} min={0} max={360} suffix="°" onChange={setAngle} />
      <Field label="Strength" value={strength} min={0} max={100} onChange={setStrength} />
      <Field label="Warmth" value={warmth} min={-100} max={100} onChange={setWarmth} />
      <p className="muted cx-note">The AI reads the shape of the scene from depth and lights its surfaces from the direction you choose.</p>
    </Panel>
  );
}

function PsdLossDialog({ losses }: { losses: string[] }) {
  return (
    <AppModal open onClose={close} heading="Some layers will not stay editable in PSD" className="cx-dialog is-wide">
      <div className="app-modal-form cx-dialog-body">
        <p>Photoshop files cannot hold everything this document uses:</p>
        <ul className="cx-loss-list">{losses.map((l) => <li key={l}>{l}</li>)}</ul>
        <p className="muted">Text layers, masks, groups, blend modes and supported adjustments stay editable. To keep everything exactly as it is, save a ChromaLab project file as well; it opens in Compose with every layer intact.</p>
        <footer className="app-modal-actions cx-dialog-foot">
          <button type="button" className="btn btn-quiet" onClick={close}>Cancel</button>
          <button type="button" className="btn btn-secondary" onClick={() => { close(); void saveProjectFile(); }}>Save project file</button>
          <button type="button" className="btn btn-primary" autoFocus onClick={() => { close(); void saveProjectFile().then(() => savePsd(true)); }}>Save both</button>
          <button type="button" className="btn btn-quiet" onClick={() => { close(); void savePsd(true); }}>PSD only</button>
        </footer>
      </div>
    </AppModal>
  );
}

function SendDevelopDialog() {
  const router = useRouter();
  return (
    <AppModal open onClose={close} heading="Open a flattened copy in Develop?" className="cx-dialog">
      <div className="app-modal-form cx-dialog-body">
        <p>Develop edits single photos, so the copy is flattened: layers, masks, text and transparency are merged onto white.</p>
        <p className="muted">This document stays as it is in Compose and in your recent documents.</p>
        <footer className="app-modal-actions cx-dialog-foot">
          <button type="button" className="btn btn-quiet" onClick={close}>Cancel</button>
          <button type="button" className="btn btn-primary" autoFocus onClick={() => { close(); void import('./Compose').then((m) => m.sendToDevelop((href) => router.push(href))); }}>Open copy in Develop</button>
        </footer>
      </div>
    </AppModal>
  );
}

function SampleFailedDialog({ sample, name }: { sample: string; name: string }) {
  return (
    <AppModal open onClose={close} heading="Couldn't load this sample" className="cx-dialog">
      <div className="app-modal-form cx-dialog-body">
        <p>{name} did not download. Check the connection and try again, or open one of your own photos.</p>
        <footer className="app-modal-actions cx-dialog-foot">
          <button type="button" className="btn btn-quiet" onClick={() => { close(); document.getElementById('cx-open')?.click(); }}>Open your own photo</button>
          <button type="button" className="btn btn-primary" autoFocus onClick={() => { close(); void import('./Compose').then((m) => m.openSample(sample)); }}>Retry</button>
        </footer>
      </div>
    </AppModal>
  );
}

function SaveFailedDialog({ error }: { error: string }) {
  return (
    <AppModal open onClose={close} heading="Your latest changes are not saved yet" className="cx-dialog is-wide">
      <div className="app-modal-form cx-dialog-body">
        <p>The document is still open, so nothing is lost. Saving to this device failed: {error}</p>
        <p className="muted">Download a backup to keep every layer, or try again after freeing browser storage.</p>
        <footer className="app-modal-actions cx-dialog-foot">
          <button type="button" className="btn btn-quiet" onClick={() => { close(); S().close(); }}>Close without saving</button>
          <button type="button" className="btn btn-secondary" onClick={() => void saveProjectFile()}>Download backup</button>
          <button type="button" className="btn btn-quiet" onClick={close}>Keep editing</button>
          <button type="button" className="btn btn-primary" autoFocus onClick={() => { close(); void closeDocument(); }}>Retry</button>
        </footer>
      </div>
    </AppModal>
  );
}

const BACKDROPS: { value: AI.BackdropKind; label: string }[] = [
  { value: 'studio', label: 'Studio light' }, { value: 'gradient', label: 'Gradient' }, { value: 'color', label: 'Solid color' },
  { value: 'blur', label: 'Blurred original' }, { value: 'none', label: 'Shadow only' },
];

function BackgroundDialog() {
  const [b, setB] = useState<AI.Backdrop>({ kind: 'studio', color: '#f4f1ec', color2: '#cfc8bf', blur: 45, shadow: 45 });
  const set = (p: Partial<AI.Backdrop>) => setB((o) => ({ ...o, ...p }));
  return (
    <Panel title="AI background" onOk={() => { AI.aiBackground(b); close(); }} ok="Add background">
      <div className="cx-choice"><span>Backdrop</span><Select label="Backdrop" value={b.kind} options={BACKDROPS} onChange={(v) => set({ kind: v })} /></div>
      {(b.kind === 'studio' || b.kind === 'gradient' || b.kind === 'color') && <div className="cx-row">
        <ColorField label={b.kind === 'color' ? 'Color' : b.kind === 'studio' ? 'Light' : 'Top'} value={b.color} onChange={(c) => set({ color: c })} />
        {b.kind !== 'color' && <ColorField label={b.kind === 'studio' ? 'Edges' : 'Bottom'} value={b.color2} onChange={(c) => set({ color2: c })} />}
      </div>}
      {b.kind === 'blur' && <Field label="Blur" value={b.blur} min={5} max={100} onChange={(v) => set({ blur: v })} />}
      <Field label="Ground shadow" value={b.shadow} min={0} max={100} onChange={(v) => set({ shadow: v })} />
      <p className="muted cx-note">Adds new layers under the selected cut-out, so you can change or delete them later. Run AI remove background first.</p>
    </Panel>
  );
}

function StyleDialog({ tab: initial }: { tab: 'shadow' | 'stroke' | 'glow' }) {
  const doc = S().doc!;
  const l = activeLayer(doc);
  const start = useRef<Doc>(doc);
  const [tab, setTab] = useState(initial);
  const [styles, setStyles] = useState<Styles>(l?.styles ?? {});
  useEffect(() => { if (l) S().patch(replaceLayer(start.current, l.id, { styles })); }, [styles, l]);
  if (!l) return null;
  const DEF = { shadow: { color: '#000000', opacity: 60, angle: 120, distance: 12, size: 18 }, stroke: { color: '#ffffff', size: 4, opacity: 100 }, glow: { color: '#ffe9b0', opacity: 70, size: 24 } };
  const cur = styles[tab] as Record<string, number | string> | undefined;
  const set = (k: string, v: number | string) => setStyles({ ...styles, [tab]: { ...(styles[tab] ?? DEF[tab]), [k]: v } });
  return (
    <Panel title="Layer style" onCancel={() => { S().patch(start.current); close(); }}
      onOk={() => { const now = S().doc!; useCompose.setState({ doc: start.current }); S().commit(now, 'Layer style'); close(); }}>
      <div className="cx-seg" role="tablist">
        {(['shadow', 'stroke', 'glow'] as const).map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t === 'shadow' ? 'Drop shadow' : t === 'stroke' ? 'Stroke' : 'Outer glow'}{styles[t] ? ' ✓' : ''}</button>)}
      </div>
      <Check label="Enabled" checked={!!cur} onChange={(c) => setStyles({ ...styles, [tab]: c ? DEF[tab] : undefined })} />
      {cur && <>
        <ColorField label="Color" value={cur.color as string} onChange={(c) => set('color', c)} />
        <Field label="Opacity" value={cur.opacity as number} min={0} max={100} suffix="%" onChange={(v) => set('opacity', v)} />
        <Field label="Size" value={cur.size as number} min={0} max={250} suffix="px" onChange={(v) => set('size', v)} />
        {tab === 'shadow' && <>
          <Field label="Angle" value={cur.angle as number} min={-180} max={180} suffix="°" onChange={(v) => set('angle', v)} />
          <Field label="Distance" value={cur.distance as number} min={0} max={500} suffix="px" onChange={(v) => set('distance', v)} />
        </>}
      </>}
    </Panel>
  );
}

function RenameLayerDialog({ layerId }: { layerId: string }) {
  const layer = S().doc?.layers.find((item) => item.id === layerId);
  const [name, setName] = useState(layer?.name ?? '');
  if (!layer) return null;
  return <Panel title="Rename layer" ok="Save name" busy={!name.trim()} onOk={() => {
    if (name.trim() !== layer.name) A.updateLayer(layerId, { name: name.trim() }, 'Rename layer');
    close();
  }}>
    <label className="app-modal-field">Layer name
      <input className="app-text-input" value={name} maxLength={120} required onChange={(event) => setName(event.target.value)} />
    </label>
  </Panel>;
}

const SHORTCUTS: [string, string][] = [
  ['V', 'Move'], ['M', 'Marquee'], ['L', 'Lasso'], ['W', 'Object selection, quick selection, magic wand'], ['C', 'Crop'], ['I', 'Eyedropper'],
  ['J', 'Healing tools, red eye'], ['B', 'Brush, pencil'], ['S', 'Clone stamp'], ['E', 'Eraser, magic eraser'], ['G', 'Gradient, paint bucket'],
  ['R', 'Blur, sharpen, smudge'], ['O', 'Dodge, burn, sponge'], ['P', 'Pen'], ['T', 'Type'], ['U', 'Shapes'], ['H / Space', 'Hand'], ['Z', 'Zoom'],
  ['Shift + tool key', 'Cycle tools in a group'], ['[ and ]', 'Brush size'], ['Alt + right-drag', 'Brush size (sideways) and hardness (up, down)'],
  ['Ctrl Alt + drag', 'Brush size and hardness (Mac style)'], ['X', 'Swap colors'], ['D', 'Default colors'], ['Alt-click', 'Clone source, eyedropper to background'],
  ['Shift-click', 'Straight brush line'], ['Ctrl Z / Ctrl Shift Z', 'Undo, redo'], ['Ctrl T', 'Free transform'], ['Ctrl J', 'Layer via copy (or duplicate)'],
  ['Shift Ctrl J', 'Layer via cut'], ['Ctrl Shift N', 'New layer'], ['Ctrl E', 'Merge down'], ['Shift Ctrl E', 'Merge visible'], ['Ctrl Alt Shift E', 'Stamp visible'],
  ['Ctrl Alt G', 'Clipping mask'], ['Ctrl [ / ]', 'Send backward, bring forward'], ['Delete', 'Clear selection, or delete layer'],
  ['Alt Backspace', 'Fill with foreground'], ['Ctrl Backspace', 'Fill with background'], ['Shift F5', 'Fill'], ['Shift F6', 'Feather'],
  ['Ctrl A / Ctrl D', 'Select all, deselect'], ['Shift Ctrl D', 'Reselect'], ['Shift Ctrl I', 'Inverse selection'], ['Ctrl-click thumbnail', 'Select layer pixels'],
  ['Ctrl L / M / U / I', 'Levels, curves, hue/saturation, invert'], ['Shift Ctrl U', 'Desaturate'], ['Shift Ctrl L', 'Auto tone'], ['Shift Ctrl B', 'Auto color'],
  ['Ctrl F', 'Repeat last filter'], ['Ctrl Enter', 'Pen path to selection'], ['Ctrl 0 / Ctrl 1', 'Fit, 100%'], ['Ctrl + / −', 'Zoom'], ['Ctrl R', 'Rulers'],
  ['F4', 'Hide side panels'], ['F6 / F7', 'Color, layers panels'], ['Ctrl S', 'Save to recent documents'], ['Ctrl Shift S', 'Save as PSD'],
  ["Shift Ctrl '", 'Quick export as PNG'], ['Ctrl Alt Shift W', 'Export as'], ['Right-click', 'Context menu for canvas, layers and tools'],
];

function Shortcuts() {
  return (
    <Panel title="Keyboard shortcuts" wide>
      <dl className="cx-keys">{SHORTCUTS.map(([k, l]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{l}</dd></div>)}</dl>
    </Panel>
  );
}

export function ComposeDialogs() {
  const dialog = useComposeUI((s) => s.dialog);
  return <>
    {dialog && <DialogSwitch d={dialog} key={JSON.stringify(dialog)} />}
  </>;
}


function DialogSwitch({ d }: { d: DialogId }) {
  switch (d.id) {
    case 'new': return <NewDocDialog />;
    case 'export': return <ExportDialog />;
    case 'exportLayers': return <ExportLayersDialog />;
    case 'imageSize': return <ImageSizeDialog canvas={false} />;
    case 'canvasSize': return <ImageSizeDialog canvas />;
    case 'filter': { const f = FILTERS.find((x) => x.id === d.filter); return f ? <FilterDialog filter={f} /> : null; }
    case 'adjust': return <AdjustDialog kind={d.kind} />;
    case 'modify': return <ModifyDialog kind={d.kind} />;
    case 'colorRange': return <ColorRangeDialog />;
    case 'fill': return <FillDialog />;
    case 'stroke': return <StrokeDialog />;
    case 'skyReplace': return <SkyDialog />;
    case 'matchColor': return <MatchDialog />;
    case 'depthBlur': return <DepthDialog />;
    case 'aiFog': return <FogDialog />;
    case 'aiRelight': return <RelightDialog />;
    case 'aiBackground': return <BackgroundDialog />;
    case 'psdLoss': return <PsdLossDialog losses={d.losses} />;
    case 'saveFailed': return <SaveFailedDialog error={d.error} />;
    case 'sendDevelop': return <SendDevelopDialog />;
    case 'sampleFailed': return <SampleFailedDialog sample={d.sample} name={d.name} />;
    case 'skinSmooth': return <OneSlider title="Skin smoothing" label="Smoothness" def={50} min={0} max={100} preview run={(v, p) => A.skinSmoothing(v, p)} />;
    case 'denoise': return <OneSlider title="Denoise" label="Strength" def={50} min={1} max={100} run={(v) => A.denoise(v)} />;
    case 'harmonize': return <OneSlider title="Harmonize" label="Amount" def={70} min={0} max={100} suffix="%" run={(v) => A.harmonize(v)} />;
    case 'layerStyle': return <StyleDialog tab={d.tab} />;
    case 'shortcuts': return <Shortcuts />;
    case 'renameLayer': return <RenameLayerDialog layerId={d.layerId} />;
  }
}
