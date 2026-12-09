'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { AppModal } from '@/components/ui/AppModal';
import { Icon } from '@/components/ui/Icon';
import { toast } from '@/components/ui/Toast';
import { thumbnail } from '@/lib/compose/render';
import { ColorSwatch, NumberBox, Select } from './Controls';
import { useCompose } from '@/lib/compose/store';
import { useComposeUI } from '@/lib/compose/ui';
import {
  BACKGROUNDS, CATEGORIES, PRESETS, UNITS, createDoc, deletePreset, fromPx, recentSizes, rememberSize, savePreset, savedPresets,
  sizeLabel, sizeProblem, templatesFor, toPx, type Background, type Category, type DocSpec, type Preset, type ResUnit, type Template, type Unit,
} from '@/lib/compose/new-doc';

const S = () => useCompose.getState();
const close = () => useComposeUI.getState().setDialog(null);
const FIRST_ROWS = 8;

/** Rendered template previews, kept for the session. */
const previews = new Map<string, string>();

function initialSpec(): DocSpec {
  const last = recentSizes()[0];
  const base = last ?? PRESETS.web[1];
  return { name: 'Untitled-1', width: base.width, height: base.height, ppi: base.ppi, unit: base.unit, background: 'white', custom: '#ffffff' };
}

/** Number input that lets you type freely and only commits valid numbers. */
function NumberField({ label, value, onCommit, step = 'any', min = 0 }: { label: string; value: number; onCommit: (v: number) => void; step?: string; min?: number }) {
  return <NumberBox label={label} hideLabel width={120} value={value} min={min > 0 ? min : 0.001} step={step === '1' ? 1 : 0.1} digits={step === '1' ? 0 : 3}
    onChange={(v) => { if (v > min) onCommit(v); }} />;
}

function PageIcon({ w, h }: { w: number; h: number }) {
  const k = 52 / Math.max(w, h);
  return <span className="cx-nd-page" aria-hidden="true" style={{ width: Math.max(10, w * k), height: Math.max(10, h * k) }}>
    <Icon name="newFile" size={18} />
  </span>;
}

function TemplateCard({ t, selected, onPick }: { t: Template; selected: boolean; onPick: () => void }) {
  const [src, setSrc] = useState(() => previews.get(t.id) ?? '');
  useEffect(() => {
    if (src) return;
    // build after the dialog has painted so opening stays instant
    const timer = setTimeout(() => {
      const url = thumbnail(t.build(), 360).toDataURL('image/jpeg', 0.85);
      previews.set(t.id, url);
      setSrc(url);
    }, 30);
    return () => clearTimeout(timer);
  }, [t, src]);
  return <button type="button" className={`cx-nd-template ${selected ? 'is-on' : ''}`} aria-pressed={selected} onClick={onPick} onDoubleClick={onPick}>
    <span className="cx-nd-template-art">{/* eslint-disable-next-line @next/next/no-img-element -- local data URL preview */}
      {src ? <img src={src} alt="" /> : <span className="cx-nd-loading" />}</span>
    <span className="cx-nd-template-meta"><span>{t.name}</span><span className="muted mono">{t.width} × {t.height}</span></span>
  </button>;
}

export function NewDocDialog() {
  const [cat, setCat] = useState<Category>(() => (recentSizes().length ? 'recent' : 'photo'));
  const [spec, setSpec] = useState<DocSpec>(initialSpec);
  const [picked, setPicked] = useState<string | null>(null);
  const [template, setTemplate] = useState<Template | null>(null);
  const [all, setAll] = useState(false);
  const [resUnit, setResUnit] = useState<ResUnit>('ppi');
  const [saved, setSaved] = useState<Preset[]>(savedPresets);
  const [recent] = useState<Preset[]>(recentSizes);
  const bgColor = useCompose((s) => s.bg);
  const nameId = useId();

  const presets = cat === 'recent' ? recent : cat === 'saved' ? saved : PRESETS[cat];
  const shown = all ? presets : presets.slice(0, FIRST_ROWS);
  const templates = cat === 'recent' || cat === 'saved' ? [] : templatesFor(cat);
  const set = (patch: Partial<DocSpec>) => { setSpec((s) => ({ ...s, ...patch })); setPicked(null); setTemplate(null); };
  const problem = sizeProblem(spec.width, spec.height);
  const megabytes = (spec.width * spec.height * 4) / 1024 / 1024;
  const swatch = spec.background === 'white' ? '#ffffff' : spec.background === 'black' ? '#000000' : spec.background === 'bg' ? bgColor : spec.background === 'custom' ? spec.custom : null;
  const portrait = spec.height >= spec.width;
  const unitStep = spec.unit === 'px' ? '1' : 'any';

  function pick(pr: Preset, key: string) {
    setSpec((s) => ({ ...s, width: pr.width, height: pr.height, ppi: pr.ppi, unit: pr.unit, name: cat === 'saved' ? pr.name : s.name }));
    setPicked(key); setTemplate(null);
  }
  function pickTemplate(t: Template) {
    setTemplate(t); setPicked(null);
    setSpec((s) => ({ ...s, name: t.name, width: t.width, height: t.height, ppi: t.ppi, unit: 'px' }));
  }
  function setResolution(value: number) {
    const ppi = Math.max(1, Math.min(10000, resUnit === 'ppcm' ? value * 2.54 : value));
    // physical units keep their printed size, so the pixel count follows the resolution
    if (spec.unit === 'px') set({ ppi });
    else set({ ppi, width: Math.round((spec.width * ppi) / spec.ppi), height: Math.round((spec.height * ppi) / spec.ppi) });
  }
  function create() {
    if (problem) return;
    const doc = template ? { ...template.build(), name: spec.name.trim() || template.name } : createDoc(spec, bgColor);
    if (!template) rememberSize({ name: `${spec.width} × ${spec.height}`, width: spec.width, height: spec.height, ppi: spec.ppi, unit: spec.unit });
    S().open(doc);
    close();
  }
  function save() {
    const name = spec.name.trim() || `${spec.width} × ${spec.height}`;
    savePreset({ name, width: spec.width, height: spec.height, ppi: spec.ppi, unit: spec.unit });
    setSaved(savedPresets());
    toast(`Saved “${name}” to your presets`);
  }

  const counts = useMemo(() => Object.fromEntries(CATEGORIES.map((c) => [c.id, c.id === 'recent' ? recent.length : c.id === 'saved' ? saved.length : PRESETS[c.id].length])), [recent, saved]);

  return (
    <AppModal open onClose={close} heading="New document" className="cx-newdlg">
      <div className="cx-nd-tabs" role="tablist" aria-label="Preset categories">
        {CATEGORIES.map((c) => <button key={c.id} type="button" role="tab" aria-selected={cat === c.id}
          onClick={() => { setCat(c.id); setAll(false); }}>
          {c.id === 'recent' && <Icon name="history" size={15} />}{c.label}
        </button>)}
      </div>
      <form className="cx-nd-body" noValidate onSubmit={(e) => { e.preventDefault(); create(); }}>
        <div className="cx-nd-browse">
          <h3 className="cx-nd-heading">{cat === 'recent' ? 'Recently used sizes' : cat === 'saved' ? 'Saved presets' : 'Blank document presets'} <span className="muted">({counts[cat]})</span></h3>
          {!presets.length && <p className="cx-nd-empty muted">{cat === 'recent'
            ? 'Sizes you create appear here.'
            : 'Set a size on the right, then use the save button next to the name to keep it here.'}</p>}
          <div className="cx-nd-grid" role="list">
            {shown.map((pr, i) => {
              const key = `${cat}:${i}:${pr.name}`;
              const on = picked === key || (!picked && !template && pr.width === spec.width && pr.height === spec.height && pr.ppi === spec.ppi);
              return <div key={key} role="listitem" className="cx-nd-card-wrap">
                <button type="button" className={`cx-nd-card ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => pick(pr, key)} onDoubleClick={() => { pick(pr, key); setTimeout(() => (document.querySelector('.cx-nd-create') as HTMLButtonElement | null)?.click()); }}>
                  <PageIcon w={pr.width} h={pr.height} />
                  <span className="cx-nd-card-name">{pr.name}</span>
                  <span className="cx-nd-card-size muted">{sizeLabel(pr)}</span>
                </button>
                {cat === 'saved' && <button type="button" className="cx-nd-remove" aria-label={`Delete preset ${pr.name}`} title="Delete preset"
                  onClick={() => { deletePreset(pr.name); setSaved(savedPresets()); }}><Icon name="x" size={12} /></button>}
              </div>;
            })}
          </div>
          {presets.length > FIRST_ROWS && <button type="button" className="cx-nd-more" onClick={() => setAll((v) => !v)}>
            {all ? 'Show fewer presets' : 'View all presets'}<Icon name={all ? 'minus' : 'plus'} size={13} />
          </button>}
          {!!templates.length && <>
            <h3 className="cx-nd-heading">Templates <span className="muted">({templates.length})</span></h3>
            <div className="cx-nd-templates">
              {templates.map((t) => <TemplateCard key={t.id} t={t} selected={template?.id === t.id} onPick={() => pickTemplate(t)} />)}
            </div>
            <p className="cx-nd-note muted">Templates open as editable text and shape layers.</p>
          </>}
        </div>

        <aside className="cx-nd-details" aria-label="Preset details">
          <h3 className="cx-nd-label">{template ? 'Template details' : 'Preset details'}</h3>
          <div className="cx-nd-name">
            <label htmlFor={nameId} className="sr-only">Document name</label>
            <input id={nameId} value={spec.name} onChange={(e) => setSpec((s) => ({ ...s, name: e.target.value }))} />
            <button type="button" className="icon-btn" title="Save these settings as a preset" aria-label="Save preset" disabled={!!template} onClick={save}><Icon name="save" size={16} /></button>
          </div>

          <fieldset className="cx-nd-fields" disabled={!!template}>
            <div className="cx-nd-field"><span>Width</span>
              <span className="cx-nd-pair">
                <NumberField label="Width" step={unitStep} value={fromPx(spec.width, spec.unit, spec.ppi)} onCommit={(v) => set({ width: toPx(v, spec.unit, spec.ppi) })} />
                <Select label="Units" value={spec.unit} onChange={(u) => set({ unit: u as Unit })} options={UNITS.map((u) => ({ value: u.id, label: u.label }))} />
              </span>
            </div>
            <div className="cx-nd-row">
              <div className="cx-nd-field"><span>Height</span>
                <NumberField label="Height" step={unitStep} value={fromPx(spec.height, spec.unit, spec.ppi)} onCommit={(v) => set({ height: toPx(v, spec.unit, spec.ppi) })} />
              </div>
              <div className="cx-nd-field"><span>Orientation</span>
                <span className="cx-nd-orient" role="radiogroup" aria-label="Orientation">
                  <button type="button" role="radio" aria-checked={portrait} title="Portrait" aria-label="Portrait"
                    onClick={() => { if (!portrait) set({ width: spec.height, height: spec.width }); }}><span className="is-portrait" /></button>
                  <button type="button" role="radio" aria-checked={!portrait} title="Landscape" aria-label="Landscape"
                    onClick={() => { if (portrait && spec.width !== spec.height) set({ width: spec.height, height: spec.width }); }}><span className="is-landscape" /></button>
                </span>
              </div>
            </div>
            <div className="cx-nd-field"><span>Resolution</span>
              <span className="cx-nd-pair">
                <NumberField label="Resolution" value={resUnit === 'ppcm' ? Math.round((spec.ppi / 2.54) * 100) / 100 : spec.ppi} onCommit={setResolution} />
                <Select label="Resolution units" value={resUnit} onChange={(u) => setResUnit(u as ResUnit)}
                  options={[{ value: 'ppi', label: 'Pixels/Inch' }, { value: 'ppcm', label: 'Pixels/Centimeter' }]} />
              </span>
            </div>
            <div className="cx-nd-field"><span>Background contents</span>
              <span className="cx-nd-pair">
                <Select label="Background contents" value={spec.background} onChange={(b) => set({ background: b as Background })}
                  options={BACKGROUNDS.map((b) => ({ value: b.id, label: b.label }))} />
                {swatch ? <ColorSwatch label="Background color" value={swatch} onChange={(c) => set({ background: 'custom', custom: c })} />
                  : <span className="cx-nd-swatch is-clear" title="Transparent" aria-label="Transparent background" />}
              </span>
            </div>
          </fieldset>

          <details className="cx-nd-advanced">
            <summary><Icon name="caretRight" size={12} />Advanced options</summary>
            <dl>
              <dt>Color mode</dt><dd>RGB color, 8 bit</dd>
              <dt>Color profile</dt><dd>sRGB IEC61966-2.1</dd>
              <dt>Pixel aspect ratio</dt><dd>Square pixels</dd>
            </dl>
            <p className="muted">Compose works in 8-bit sRGB, the same space your browser and screen use.</p>
          </details>

          <div className="cx-nd-summary">
            <span className="mono">{spec.width.toLocaleString()} × {spec.height.toLocaleString()} px</span>
            <span className="muted">{(spec.width * spec.height / 1e6).toFixed(1)} MP · {megabytes < 1024 ? `${megabytes.toFixed(1)} MB` : `${(megabytes / 1024).toFixed(2)} GB`}</span>
          </div>
          {problem && <p className="cx-warn" role="alert">{problem}</p>}

          <footer className="cx-nd-actions">
            <button type="button" className="btn btn-quiet" onClick={close}>Close</button>
            <button type="submit" className="btn btn-primary cx-nd-create" disabled={!!problem}>{template ? 'Open' : 'Create'}</button>
          </footer>
        </aside>
      </form>
    </AppModal>
  );
}
