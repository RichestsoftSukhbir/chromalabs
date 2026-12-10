'use client';

import { Hint } from '@/components/ui/Hint';
import './studio.css';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '@/components/ui/Icon';
import { Segmented } from '@/components/ui/Segmented';
import { Slider } from '@/components/ui/Slider';
import { toast } from '@/components/ui/Toast';
import { SheetGrip } from './Develop';
import { useEditor, useShownRecipe, type LeftTab } from '@/store/editor';
import { useLibrary } from '@/store/library';
import { PREMIUM_PRESETS, STARTER_PRESETS, type Preset } from '@/lib/recipe/presets';
import { applyPartial, cloneRecipe, normalize, type Recipe } from '@/lib/recipe/recipe';
import { explain, summarize } from '@/lib/recipe/explain';
import { fromChromaFile, parseXmp, toChromaFile, MAX_PRESET_BYTES, type XmpResult } from '@/lib/recipe/files';
import { download, saveProjectNow, slug } from '@/lib/editor-actions';
import { newId } from '@/lib/storage';


// ---------- presets ----------
function PresetThumb({ preset }: { preset: Preset }) {
  return <canvas className="preset-thumb" width={192} height={128} data-preset={preset.id} aria-hidden="true" />;
}

/** Re-renders every preset tile with the user's own photo. */
function useThumbnails(presets: Preset[], container: React.RefObject<HTMLElement | null>, active: boolean) {
  const image = useEditor((s) => s.image);
  const historyIndex = useEditor((s) => s.history.index);
  const engine = useEditor((s) => s.engine);
  useEffect(() => {
    if (!active || !image || !engine?.width) return;
    const t = setTimeout(() => {
      const { recipe } = useEditor.getState();
      const tw = 192, th = 128, ar = engine.width / engine.height;
      let sw = engine.width, sh = engine.height, sx = 0, sy = 0;
      if (ar > tw / th) { sw = engine.height * (tw / th); sx = (engine.width - sw) / 2; } else { sh = engine.width / (tw / th); sy = (engine.height - sh) / 2; }
      container.current?.querySelectorAll<HTMLCanvasElement>('canvas[data-preset]').forEach((c) => {
        const p = presets.find((x) => x.id === c.dataset.preset);
        if (!p) return;
        engine.setRecipe(applyPartial(recipe, p.recipe));
        const px = engine.renderRegion(sx, sy, sw, sh, tw, th);
        c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.buffer as ArrayBuffer), tw, th), 0, 0);
      });
      useEditor.getState().redraw();
    }, 300);
    return () => clearTimeout(t);
  }, [presets, image, engine, historyIndex, active, container]);
}

function PresetRow({ preset, onDelete }: { preset: Preset; onDelete?: () => void }) {
  const hasImage = useEditor((s) => !!s.image);
  return (
    <div className="preset-row">
      <button
        type="button"
        className="preset"
        disabled={!hasImage}
        onPointerEnter={(e) => { if (e.pointerType === 'mouse' && hasImage) useEditor.getState().setPreview(applyPartial(useEditor.getState().recipe, preset.recipe)); }}
        onPointerLeave={() => { if (useEditor.getState().preview) useEditor.getState().setPreview(null); }}
        onClick={() => {
          useEditor.getState().applyPreset(preset.name, preset.recipe);
          if (window.innerWidth <= 860) toast(`${preset.name} applied`);
        }}
      >
        <PresetThumb preset={preset} />
        <span className="preset-text">
          <span className="preset-name">{preset.name}</span>
          <span className="preset-note">{preset.note}</span>
        </span>
      </button>
      {onDelete && (
        <button type="button" className="icon-btn icon-btn-sm preset-del" aria-label={`Delete ${preset.name}`} onClick={onDelete}><Icon name="trash" size={14} /></button>
      )}
    </div>
  );
}

function PresetAmount() {
  const pb = useEditor((s) => s.presetBlend);
  if (!pb) return null;
  return (
    <div className="preset-amount">
      <Slider label={`${pb.name} amount`} value={pb.amount} min={0} max={100} def={100} track="start" signed={false}
        onChange={(v) => useEditor.getState().setPresetAmount(v)} onCommit={(v) => useEditor.getState().setPresetAmount(v, true)} />
    </div>
  );
}

function PresetsPane({ active }: { active: boolean }) {
  const userPresets = useLibrary((s) => s.presets);
  const ref = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [report, setReport] = useState<{ file: string; result: XmpResult } | null>(null);
  const [premiumAccess, setPremiumAccess] = useState(false);
  const all = [...STARTER_PRESETS, ...(premiumAccess ? PREMIUM_PRESETS : []), ...userPresets];
  useThumbnails(all, ref, active);

  useEffect(() => {
    if (!active) return;
    fetch('/api/razorpay/access', { cache: 'no-store' }).then((response) => response.json() as Promise<{ active?: boolean }>).then((result) => setPremiumAccess(!!result.active)).catch(() => setPremiumAccess(false));
  }, [active]);

  const importFile = async (file: File) => {
    if (file.size > MAX_PRESET_BYTES) { toast('That preset file is over 1 MB'); return; }
    const text = await file.text();
    try {
      if (/\.xmp$/i.test(file.name) || text.includes('crs:')) setReport({ file: file.name, result: parseXmp(text) });
      else {
        const p = fromChromaFile(text);
        addPreset(p.name, p.recipe, 'imported');
      }
    } catch (e) { toast(e instanceof Error ? e.message : 'That preset could not be read'); }
  };

  const addPreset = (n: string, recipe: Recipe, collection: Preset['collection']) => {
    useLibrary.getState().addPreset({ id: newId(), name: n, note: summarize(recipe), collection, recipe });
    toast(`${collection === 'imported' ? 'Imported' : 'Saved'} “${n}”`);
  };

  return (
    <div ref={ref}>
      <PresetAmount />
      <div className="list-head"><span>Starter looks</span></div>
      <div className="preset-list" role="list">
        {STARTER_PRESETS.map((p) => <PresetRow key={p.id} preset={p} />)}
        {premiumAccess && PREMIUM_PRESETS.map((p) => <PresetRow key={p.id} preset={p} />)}
      </div>
      <div className="list-head">
        <span>Your presets</span>
        <span className="list-tools">
          <Hint text="Save current edit as a preset"><button type="button" className="icon-btn icon-btn-sm" aria-label="Save current edit as a preset" onClick={() => setSaving(!saving)}><Icon name="plus" size={14} /></button></Hint>
          <Hint text="Import .xmp or .chroma"><button type="button" className="icon-btn icon-btn-sm" aria-label="Import a .xmp or .chroma preset" onClick={() => fileRef.current?.click()}><Icon name="fileUp" size={14} /></button></Hint>
          <Hint text="Download as .chroma"><button type="button" className="icon-btn icon-btn-sm" aria-label="Download the current edit as a .chroma preset"
            onClick={() => { const s = useEditor.getState(); download(new Blob([toChromaFile(s.name, s.recipe)], { type: 'application/json' }), `${slug(s.name)}.chroma`); }}><Icon name="fileDown" size={14} /></button></Hint>
        </span>
      </div>
      <input ref={fileRef} type="file" accept=".xmp,.chroma,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ''; }} />
      {saving && (
        <form className="save-row" onSubmit={(e) => {
          e.preventDefault();
          addPreset(name.trim() || `Preset ${userPresets.length + 1}`, cloneRecipe(useEditor.getState().recipe), 'user');
          setName(''); setSaving(false);
        }}>
          <label className="sr-only" htmlFor="preset-name">Preset name</label>
          <input id="preset-name" className="input input-sm" placeholder="Preset name" maxLength={60} autoFocus value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn btn-primary btn-sm" type="submit">Save</button>
        </form>
      )}
      <div className="preset-list" role="list">
        {userPresets.length ? userPresets.map((p) => <PresetRow key={p.id} preset={p} onDelete={() => useLibrary.getState().removePreset(p.id)} />)
          : <p className="empty-note">Save the current edit, or import a .xmp or .chroma file</p>}
      </div>
      {report && (
        <ImportReport file={report.file} result={report.result}
          onClose={() => setReport(null)}
          onApply={() => {
            addPreset(report.result.name, report.result.recipe, 'imported');
            if (useEditor.getState().image) useEditor.getState().applyPreset(report.result.name, report.result.recipe);
            setReport(null);
          }} />
      )}
    </div>
  );
}

export function ImportReport({ file, result, onClose, onApply }: { file: string; result: XmpResult; onClose: () => void; onApply?: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className="dialog" onClose={onClose} aria-labelledby="report-title">
      <div className="dialog-body">
        <header className="dialog-head"><h2 id="report-title">Preset compatibility</h2></header>
        <p className="report-lead"><span className="mono">{file}</span> · {result.mapped.length} settings mapped, {result.unsupported.length} not supported yet</p>
        <p className="muted">Mapped values approximate the original editor’s rendering. Compare against a reference export before relying on an exact match.</p>
        <div className="report-cols">
          <div><div className="rcp-label">Mapped</div><ul className="report-list mono">{(result.mapped.length ? result.mapped : ['None']).map((k) => <li key={k}>{k}</li>)}</ul></div>
          <div><div className="rcp-label">Not supported</div><ul className="report-list mono is-warn">{(result.unsupported.length ? result.unsupported : ['None']).map((k) => <li key={k}>{k}</li>)}</ul></div>
        </div>
        <footer className="dialog-foot">
          <button type="button" className="btn btn-secondary" onClick={() => ref.current?.close()}>{onApply ? 'Cancel' : 'Close'}</button>
          {onApply && <button type="button" className="btn btn-primary" onClick={onApply}>Add and apply</button>}
        </footer>
      </div>
    </dialog>
  );
}

// ---------- history ----------
function HistoryPane() {
  const history = useEditor((s) => s.history);
  return (
    <>
      <div className="list-head"><span>Steps</span><span className="muted mono">{history.entries.length - 1}</span></div>
      <div className="hist-list">
        {history.entries.map((e, i) => (
          <button key={`${i}-${e.t}`} type="button" className={`hist-item ${i > history.index ? 'is-future' : ''}`} aria-current={i === history.index ? 'step' : undefined}
            onClick={() => useEditor.getState().goto(i)}>
            <span className="hist-idx mono">{String(i).padStart(2, '0')}</span><span>{e.label}</span>
          </button>
        )).reverse()}
      </div>
    </>
  );
}

// ---------- recipe ----------
export function RecipeList({ recipe, empty }: { recipe: Recipe; empty?: ReactNode }) {
  const items = explain(recipe);
  if (!items.length) return <p className="empty-note">{empty ?? 'Every adjustment you make is listed here with what it does to the photo'}</p>;
  const groups: Record<string, typeof items> = {};
  for (const it of items) (groups[it.group] ??= []).push(it);
  return (
    <>
      {Object.entries(groups).map(([g, list]) => (
        <div className="rcp-group" key={g}>
          <div className="rcp-label">{g}</div>
          {list.map((it) => (
            <div className="rcp" key={it.name}>
              <div className="rcp-top"><span className="rcp-name">{it.name}</span><span className="rcp-val mono">{it.value}</span></div>
              <p className="rcp-text">{it.text}</p>
            </div>
          ))}
        </div>
      ))}
    </>
  );
}

function RecipePane() {
  const recipe = useShownRecipe();
  const items = explain(recipe);
  return (
    <>
      <div className="list-head">
        <span>This edit</span>
        <span className="list-tools">
          <span className="muted mono">{items.length} {items.length === 1 ? 'change' : 'changes'}</span>
          <Hint text="Copy as text"><button type="button" className="icon-btn icon-btn-sm" aria-label="Copy the recipe as text"
            onClick={async () => {
              const text = items.map((x) => `${x.name}: ${x.value} — ${x.text}`).join('\n') || 'No adjustments';
              try { await navigator.clipboard.writeText(text); toast('Recipe copied'); } catch { toast('Copy is not available here'); }
            }}><Icon name="copy" size={14} /></button></Hint>
        </span>
      </div>
      <RecipeList recipe={recipe} />
    </>
  );
}

// ---------- snapshots ----------
function SnapshotsPane() {
  const snapshots = useEditor((s) => s.snapshots);
  const projectId = useEditor((s) => s.projectId);
  const [name, setName] = useState('');
  const save = (list: typeof snapshots) => { useEditor.getState().setSnapshots(list); if (projectId) saveProjectNow(); };
  return (
    <>
      <form className="save-row" onSubmit={(e) => {
        e.preventDefault();
        const n = name.trim() || `Version ${snapshots.length + 1}`;
        save([{ id: newId(), name: n, recipe: cloneRecipe(useEditor.getState().recipe), createdAt: Date.now() }, ...snapshots]);
        setName('');
        toast(`Saved “${n}”`);
      }}>
        <label className="sr-only" htmlFor="snap-name">Snapshot name</label>
        <input id="snap-name" className="input input-sm" placeholder="Name this version" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn btn-secondary btn-sm" type="submit"><Icon name="camera" size={14} /> Save</button>
      </form>
      {!snapshots.length && <p className="empty-note">Snapshots keep named versions of this edit so you can compare and return to them</p>}
      <div className="hist-list">
        {snapshots.map((s) => (
          <div className="snap" key={s.id}>
            <button type="button" className="hist-item" onClick={() => useEditor.getState().replace(normalize(s.recipe), `Snapshot: ${s.name}`)}>
              <span className="snap-text"><span>{s.name}</span><span className="muted">{summarize(s.recipe, 2)}</span></span>
            </button>
            <button type="button" className="icon-btn icon-btn-sm" aria-label={`Delete ${s.name}`} onClick={() => save(snapshots.filter((x) => x.id !== s.id))}><Icon name="trash" size={14} /></button>
          </div>
        ))}
      </div>
    </>
  );
}

// ---------- panel ----------
export function LibraryPanel({ tabs = ['presets', 'history', 'recipe', 'snapshots'], children }: { tabs?: LeftTab[]; children?: ReactNode }) {
  const tab = useEditor((s) => s.leftTab);
  const sheet = useEditor((s) => s.sheet);
  const setTab = (next: LeftTab) => {
    const state = useEditor.getState();
    state.setLeftTab(next);
    if (state.sheet && tabs.includes(state.sheet as LeftTab)) state.setSheet(next);
  };
  const current = tabs.includes(tab) ? tab : tabs[0];
  const labels: Record<LeftTab, string> = { presets: 'Presets', history: 'History', recipe: 'Recipe', snapshots: 'Versions' };
  return (
    <aside id="develop-library" className="panel panel-left" aria-label="Library">
      <SheetGrip label={sheet === 'task' ? 'Task' : labels[current] ?? 'Library'} />
      {children}
      {tabs.length > 1 && (
        <div className="panel-tabs" data-tour="history">
          <Segmented<LeftTab> label="Library" value={current} onChange={setTab} options={tabs.map((t) => ({ value: t, label: labels[t] }))} />
        </div>
      )}
      <div className="panel-body">
        <section className="tab-pane" hidden={current !== 'presets'}><PresetsPane active={current === 'presets'} /></section>
        <section className="tab-pane" hidden={current !== 'history'}><HistoryPane /></section>
        <section className="tab-pane" hidden={current !== 'recipe'}><RecipePane /></section>
        <section className="tab-pane" hidden={current !== 'snapshots'}><SnapshotsPane /></section>
      </div>
    </aside>
  );
}

