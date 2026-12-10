'use client';

import { Hint } from '@/components/ui/Hint';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Slider } from '@/components/ui/Slider';
import { Segmented } from '@/components/ui/Segmented';
import { useEditor } from '@/store/editor';
import {
  ASPECTS, MASK_ADJUST_KEYS, MAX_MASKS, defaultCrop, fitCropToRotation, frameSize, newMask,
  type Crop, type Mask, type MaskAdjust, type MaskKind,
} from '@/lib/recipe/recipe';
import { applyAutoStraighten, applyDustDetection } from '@/lib/editor-actions';
import { newId } from '@/lib/storage';
import { useState } from 'react';
import { toast } from '@/components/ui/Toast';

const live = (fn: Parameters<ReturnType<typeof useEditor.getState>['live']>[0]) => useEditor.getState().live(fn);
const commit = (label: string) => useEditor.getState().commit(label);

function ToolHeader({ title, onDone, children }: { title: string; onDone?: () => void; children?: React.ReactNode }) {
  return (
    <div className="tool-head">
      <span className="tool-title">{title}</span>
      <span className="tool-actions">
        {children}
        <button type="button" className="btn btn-primary btn-sm" onClick={onDone ?? (() => useEditor.getState().setTool('none'))}>Done</button>
      </span>
    </div>
  );
}

// ---------- crop ----------
/** Fits a crop of the given pixel ratio inside the frame, centred on the current crop. */
export function applyAspect(crop: Crop, ratio: number | null, fw: number, fh: number): Crop {
  if (!ratio) return crop;
  const cx = crop.x + crop.w / 2, cy = crop.y + crop.h / 2;
  let w = crop.w, h = (crop.w * fw) / ratio / fh;
  if (h > 1) { h = 1; w = (h * fh * ratio) / fw; }
  if (w > 1) { w = 1; h = (w * fw) / ratio / fh; }
  return { ...crop, w, h, x: Math.min(1 - w, Math.max(0, cx - w / 2)), y: Math.min(1 - h, Math.max(0, cy - h / 2)) };
}

export function CropPanel() {
  const crop = useEditor((s) => s.recipe.crop);
  const straighten = useEditor((s) => s.recipe.straighten);
  const source = useEditor((s) => s.source);
  if (!source) return null;
  const [fw, fh] = frameSize(source.width, source.height, crop);

  const setAspect = (id: string) => {
    const a = ASPECTS.find((x) => x.id === id);
    const ratio = id === 'original' ? fw / fh : a?.ratio ?? null;
    live((r) => { r.crop = { ...applyAspect({ ...r.crop, w: 1, h: 1, x: 0, y: 0 }, ratio, fw, fh), aspect: id }; r.crop = fitCropToRotation(r.crop, r.straighten, fw, fh); });
    commit('Crop aspect');
  };
  const turn = (dir: 1 | -1) => {
    live((r) => { r.crop = { ...defaultCrop(), quarter: (((r.crop.quarter + dir) % 4) + 4) % 4 as Crop['quarter'], flipH: r.crop.flipH, flipV: r.crop.flipV }; });
    commit(dir > 0 ? 'Rotate right' : 'Rotate left');
  };

  return (
    <div className="tool-panel">
      <ToolHeader title="Crop and rotate" />
      <div className="grp">
        <div className="grp-label">Aspect</div>
        <div className="aspect-grid">
          {ASPECTS.map((a) => (
            <button key={a.id} type="button" className="chip" aria-pressed={crop.aspect === a.id} onClick={() => setAspect(a.id)}>{a.label}</button>
          ))}
        </div>
      </div>
      <div className="grp">
        <div className="grp-row"><span className="grp-label">Straighten</span>
          <span className="grp-tools"><button type="button" className="chip chip-sm" onClick={applyAutoStraighten}>Auto</button></span>
        </div>
        <Slider label="Angle" value={straighten} min={-45} max={45} step={0.1} digits={1}
          onChange={(v) => live((r) => { r.straighten = v; r.crop = fitCropToRotation({ ...r.crop }, v, fw, fh); })} onCommit={() => commit('Straighten')} />
      </div>
      <div className="grp">
        <div className="grp-label">Orientation</div>
        <div className="btn-row">
          <IconButton icon="rotateLeft" label="Rotate left" onClick={() => turn(-1)} />
          <IconButton icon="rotateRight" label="Rotate right" onClick={() => turn(1)} />
          <IconButton icon="flipH" label="Flip horizontal" pressed={crop.flipH} onClick={() => { live((r) => { r.crop.flipH = !r.crop.flipH; }); commit('Flip horizontal'); }} />
          <IconButton icon="flipV" label="Flip vertical" pressed={crop.flipV} onClick={() => { live((r) => { r.crop.flipV = !r.crop.flipV; }); commit('Flip vertical'); }} />
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => { live((r) => { r.crop = defaultCrop(); r.straighten = 0; }); commit('Reset crop'); }}>Reset</button>
        </div>
      </div>
      <p className="hint">Drag the corners or edges on the photo to crop, or drag inside the frame to move it. The output is {Math.round(crop.w * fw)} × {Math.round(crop.h * fh)} px.</p>
    </div>
  );
}

function IconButton({ icon, label, onClick, pressed }: { icon: IconName; label: string; onClick: () => void; pressed?: boolean }) {
  return <Hint text={label}><button type="button" className="icon-btn" aria-label={label} aria-pressed={pressed} onClick={onClick}><Icon name={icon} size={16} /></button></Hint>;
}

// ---------- heal ----------
export function HealPanel() {
  const spot = useEditor((s) => s.spot);
  const spots = useEditor((s) => s.recipe.spots);
  const active = useEditor((s) => s.activeSpot);
  const visualize = useEditor((s) => s.visualizeSpots);
  const sel = spots.find((x) => x.id === active);
  const target = sel ?? spot;

  const set = (patch: Partial<typeof spot>) => {
    if (sel) live((r) => { const s = r.spots.find((x) => x.id === sel.id); if (s) Object.assign(s, { kind: patch.kind ?? s.kind, r: patch.size ?? s.r, feather: patch.feather ?? s.feather, opacity: patch.opacity ?? s.opacity }); });
    useEditor.getState().setSpot(patch);
  };

  return (
    <div className="tool-panel">
      <ToolHeader title="Heal, clone and red-eye" />
      <div className="grp">
        <Segmented label="Spot type" value={target.kind} onChange={(v) => { set({ kind: v }); if (sel) commit('Spot type'); }}
          options={[{ value: 'heal', label: 'Heal' }, { value: 'clone', label: 'Clone' }, { value: 'redeye', label: 'Red-eye' }]} />
        <Slider label="Size" value={Math.round((sel ? sel.r : spot.size) * 1000) / 10} min={0.3} max={15} step={0.1} digits={1} signed={false} track="start"
          onChange={(v) => set({ size: v / 100 })} onCommit={() => sel && commit('Spot size')} />
        <Slider label="Feather" value={target.feather} min={0} max={100} signed={false} track="start" onChange={(v) => set({ feather: v })} onCommit={() => sel && commit('Spot feather')} />
        <Slider label="Opacity" value={target.opacity} min={0} max={100} signed={false} track="start" onChange={(v) => set({ opacity: v })} onCommit={() => sel && commit('Spot opacity')} />
      </div>
      <div className="grp">
        <div className="btn-row">
          <button type="button" className="btn btn-secondary btn-sm" onClick={applyDustDetection}><Icon name="dust" size={14} />Find dust</button>
          <button type="button" className="btn btn-quiet btn-sm" aria-pressed={visualize} onClick={() => useEditor.getState().setVisualizeSpots(!visualize)}><Icon name="eye" size={14} />Visualise spots</button>
        </div>
        <div className="btn-row">
          {sel && <button type="button" className="btn btn-quiet btn-sm" onClick={() => { live((r) => { r.spots = r.spots.filter((x) => x.id !== sel.id); }); useEditor.getState().setActiveSpot(null); commit('Delete spot'); }}><Icon name="trash" size={14} />Delete spot</button>}
          {spots.length > 0 && <button type="button" className="btn btn-quiet btn-sm" onClick={() => { live((r) => { r.spots = []; }); commit('Clear spots'); }}>Clear all ({spots.length})</button>}
        </div>
      </div>
      <p className="hint">Click a blemish to place a spot; ChromaLab picks a nearby source you can drag. Heal blends texture and tone, Clone copies exactly, Red-eye neutralises red pupils. Up to 16 spots.</p>
    </div>
  );
}

// ---------- masks ----------
const MASK_KINDS: { kind: MaskKind; label: string; icon: IconName }[] = [
  { kind: 'brush', label: 'Brush', icon: 'brush' },
  { kind: 'linear', label: 'Linear', icon: 'linear' },
  { kind: 'radial', label: 'Radial', icon: 'radial' },
  { kind: 'luminance', label: 'Luminance', icon: 'luminance' },
  { kind: 'color', label: 'Color range', icon: 'colorRange' },
  { kind: 'all', label: 'Whole image', icon: 'frame' },
];
const SMART_KINDS: { kind: MaskKind; label: string; icon: IconName }[] = [
  { kind: 'subject', label: 'AI subject', icon: 'subject' },
  { kind: 'sky', label: 'Sky', icon: 'sky' },
  { kind: 'background', label: 'AI background', icon: 'inverse' },
  { kind: 'near', label: 'AI foreground', icon: 'lens' },
  { kind: 'far', label: 'AI distance', icon: 'mountains' },
];

/** Finds the subject or sky in the original photo and stores it as mask coverage. */
async function smartRaster(kind: MaskKind): Promise<Mask['raster'] | null> {
  const image = useEditor.getState().image;
  if (!image) return null;
  const { selectSky, selectSubject } = await import('@/lib/vision');
  const { encodeCoverage } = await import('@/lib/engine/masks');
  const src = image as CanvasImageSource & { width: number; height: number };
  const k = Math.min(1, 384 / Math.max(src.width, src.height));
  const w = Math.max(8, Math.round(src.width * k)), h = Math.max(8, Math.round(src.height * k));
  // detection runs at a larger size for cleaner edges, coverage is stored small
  const kd = Math.min(1, 900 / Math.max(src.width, src.height));
  const dw = Math.round(src.width * kd), dh = Math.round(src.height * kd);
  const c = document.createElement('canvas');
  c.width = dw; c.height = dh;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(src, 0, 0, dw, dh);
  const img = { data: g.getImageData(0, 0, dw, dh).data, width: dw, height: dh };
  const { usePro } = await import('@/lib/billing/use-pro');
  const classic = () => selectSubject(img, { quality: usePro.getState().status === 'pro' ? 'high' : 'basic' });
  let found;
  if (kind === 'sky') found = selectSky(img);
  else if (kind === 'near' || kind === 'far') {
    // depth from the on-device AI model; near = 1
    const { estimateDepth } = await import('@/lib/ai/models');
    const { otsu } = await import('@/lib/vision');
    const depth = await estimateDepth(img);
    const t = otsu(depth.data);
    const data = new Float32Array(depth.data.length);
    for (let i = 0; i < data.length; i++) {
      const v = Math.max(0, Math.min(1, (depth.data[i] - (t - 0.06)) / 0.12));
      data[i] = kind === 'near' ? v : 1 - v;
    }
    found = { data, width: depth.width, height: depth.height };
  }
  else {
    // the on-device cutout model unless it was switched off; it downloads on first use
    const { modelEnabled, segmentForeground } = await import('@/lib/segment');
    found = modelEnabled() ? await segmentForeground(img).catch(classic) : classic();
  }
  const { resizeMask } = await import('@/lib/vision');
  const small = resizeMask(found, w, h);
  const bytes = new Uint8Array(w * h);
  let any = 0;
  for (let i = 0; i < bytes.length; i++) {
    const v = kind === 'background' ? 1 - small.data[i] : small.data[i];
    bytes[i] = Math.round(Math.max(0, Math.min(1, v)) * 255);
    if (bytes[i] > 128) any++;
  }
  if (any < bytes.length * 0.005) return null;
  return { id: newId(), w, h, data: encodeCoverage(bytes) };
}

const ADJ_LABEL: Record<keyof MaskAdjust, string> = {
  exposure: 'Exposure', contrast: 'Contrast', highlights: 'Highlights', shadows: 'Shadows', whites: 'Whites', blacks: 'Blacks',
  temp: 'Temp', tint: 'Tint', saturation: 'Saturation', clarity: 'Clarity', dehaze: 'Dehaze', texture: 'Texture',
};

function updateMask(id: string, fn: (m: Mask) => void) {
  live((r) => { const m = r.masks.find((x) => x.id === id); if (m) fn(m); });
}

export function MaskPanel() {
  const masks = useEditor((s) => s.recipe.masks);
  const activeId = useEditor((s) => s.activeMask);
  const showMask = useEditor((s) => s.showMask);
  const brush = useEditor((s) => s.brush);
  const active = masks.find((m) => m.id === activeId) ?? null;

  const [finding, setFinding] = useState<MaskKind | null>(null);
  const add = async (kind: MaskKind) => {
    if (masks.length >= MAX_MASKS) return;
    let raster: Mask['raster'] | null = null;
    if (kind === 'subject' || kind === 'sky' || kind === 'background' || kind === 'near' || kind === 'far') {
      setFinding(kind);
      await new Promise((r) => setTimeout(r, 30));
      try { raster = await smartRaster(kind); } finally { setFinding(null); }
      if (!raster) { toast(kind === 'sky' ? 'No sky was found in this photo.' : 'No clear subject was found. Try a brush mask.'); return; }
    }
    const id = newId();
    live((r) => { const m = newMask(kind, id, r.masks.length + 1); if (raster) m.raster = raster; r.masks.push(m); });
    commit(`Add ${kind} mask`);
    useEditor.getState().setActiveMask(id);
    useEditor.getState().setShowMask(true);
    useEditor.getState().setBrush({ erase: false });
  };

  return (
    <div className="tool-panel">
      <ToolHeader title="Masks">
        <Hint text="Show overlay · O"><button type="button" className="icon-btn icon-btn-sm" aria-pressed={showMask} aria-label="Show mask overlay" onClick={() => useEditor.getState().setShowMask(!showMask)}><Icon name="eye" size={14} /></button></Hint>
      </ToolHeader>
      <div className="grp">
        <div className="grp-label">New mask {masks.length >= MAX_MASKS && <span className="muted">· limit of {MAX_MASKS} reached</span>}</div>
        <div className="mask-add">
          {MASK_KINDS.map((k) => (
            <button key={k.kind} type="button" className="mask-add-btn" disabled={masks.length >= MAX_MASKS} onClick={() => void add(k.kind)}>
              <Icon name={k.icon} size={18} /><span>{k.label}</span>
            </button>
          ))}
        </div>
        <div className="grp-label">Detected</div>
        <div className="mask-add">
          {SMART_KINDS.map((k) => (
            <button key={k.kind} type="button" className="mask-add-btn" disabled={masks.length >= MAX_MASKS || !!finding} aria-busy={finding === k.kind} onClick={() => void add(k.kind)}>
              <Icon name={k.icon} size={18} /><span>{finding === k.kind ? 'Finding…' : k.label}</span>
            </button>
          ))}
        </div>
      </div>
      {masks.length > 0 && (
        <div className="grp">
          <div className="grp-label">Masks</div>
          <div className="mask-list">
            {masks.map((m) => (
              <div key={m.id} className={`mask-row ${m.id === activeId ? 'is-active' : ''}`}>
                <button type="button" className="mask-name" onClick={() => useEditor.getState().setActiveMask(m.id)}>
                  <Icon name={[...MASK_KINDS, ...SMART_KINDS].find((k) => k.kind === m.kind)?.icon ?? 'masks'} size={14} />{m.name}
                </button>
                <button type="button" className="icon-btn icon-btn-sm" aria-label={m.visible ? `Hide ${m.name}` : `Show ${m.name}`} aria-pressed={!m.visible}
                  onClick={() => { updateMask(m.id, (x) => { x.visible = !x.visible; }); commit('Toggle mask'); }}><Icon name={m.visible ? 'eye' : 'eyeSlash'} size={14} /></button>
                <button type="button" className="icon-btn icon-btn-sm" aria-label={`Delete ${m.name}`}
                  onClick={() => { live((r) => { r.masks = r.masks.filter((x) => x.id !== m.id); }); commit('Delete mask'); if (m.id === activeId) useEditor.getState().setActiveMask(null); }}><Icon name="trash" size={14} /></button>
              </div>
            ))}
          </div>
        </div>
      )}
      {active && (
        <>
          <div className="grp">
            <div className="grp-row"><span className="grp-label">Shape</span>
              <span className="grp-tools">
                <button type="button" className="chip chip-sm" aria-pressed={active.invert} onClick={() => { updateMask(active.id, (m) => { m.invert = !m.invert; }); commit('Invert mask'); }}>Invert</button>
              </span>
            </div>
            {(active.kind === 'brush' || active.kind === 'linear' || active.kind === 'radial' || !!active.raster) && (
              <>
                <Segmented label="Brush mode" value={brush.erase ? 'erase' : 'add'} onChange={(v) => useEditor.getState().setBrush({ erase: v === 'erase' })}
                  options={[{ value: 'add', label: active.kind === 'brush' || active.raster ? 'Paint' : 'Paint (brush only)' }, { value: 'erase', label: 'Erase' }]} />
                <Slider label="Brush size" value={Math.round(brush.size * 1000) / 10} min={0.5} max={30} step={0.1} digits={1} signed={false} track="start" onChange={(v) => useEditor.getState().setBrush({ size: v / 100 })} />
                <Slider label="Brush feather" value={brush.feather} min={0} max={100} signed={false} track="start" onChange={(v) => useEditor.getState().setBrush({ feather: v })} />
                <Slider label="Brush flow" value={brush.flow} min={1} max={100} def={80} signed={false} track="start" onChange={(v) => useEditor.getState().setBrush({ flow: v })} />
              </>
            )}
            {active.kind === 'radial' && (
              <Slider label="Feather" value={active.radial.feather} min={0} max={100} def={50} signed={false} track="start"
                onChange={(v) => updateMask(active.id, (m) => { m.radial.feather = v; })} onCommit={() => commit('Mask feather')} />
            )}
            <Slider label="Opacity" value={active.opacity} min={0} max={100} def={100} signed={false} track="start"
              onChange={(v) => updateMask(active.id, (m) => { m.opacity = v; })} onCommit={() => commit('Mask opacity')} />
          </div>
          <RangeControls mask={active} />
          <div className="grp">
            <div className="grp-row"><span className="grp-label">Adjustments</span>
              <span className="grp-tools"><button type="button" className="chip chip-sm" onClick={() => { updateMask(active.id, (m) => { for (const k of MASK_ADJUST_KEYS) m.adjust[k] = 0; }); commit('Reset mask adjustments'); }}>Reset</button></span>
            </div>
            {MASK_ADJUST_KEYS.map((k) => (
              <Slider key={k} label={ADJ_LABEL[k]} value={active.adjust[k]}
                min={k === 'exposure' ? -4 : -100} max={k === 'exposure' ? 4 : 100} step={k === 'exposure' ? 0.01 : 1} digits={k === 'exposure' ? 2 : 0}
                track={k === 'temp' ? 'linear-gradient(90deg,#4a6fb0,#8a8a8a 50%,#c89a3c)' : k === 'tint' ? 'linear-gradient(90deg,#4f9a5a,#8a8a8a 50%,#b2589e)' : 'center'}
                onChange={(v) => updateMask(active.id, (m) => { m.adjust[k] = v; })} onCommit={() => commit(`Mask ${ADJ_LABEL[k].toLowerCase()}`)} />
            ))}
          </div>
        </>
      )}
      {!masks.length && <p className="hint">Masks apply adjustments to part of the photo. Brush paints an area, Linear fades across, Radial affects an oval, and the range masks select by brightness or color.</p>}
    </div>
  );
}

function RangeControls({ mask }: { mask: Mask }) {
  const rg = mask.range;
  const picking = useEditor((s) => s.picking);
  const setKind = (kind: Mask['range']['kind']) => { updateMask(mask.id, (m) => { m.range.kind = kind; }); commit('Mask range'); };
  return (
    <div className="grp">
      <div className="grp-row"><span className="grp-label">{mask.kind === 'luminance' || mask.kind === 'color' ? 'Range' : 'Refine by range'}</span></div>
      {mask.kind !== 'luminance' && mask.kind !== 'color' && (
        <Segmented label="Range refinement" value={rg.kind} onChange={setKind} className="seg-xs"
          options={[{ value: 'none', label: 'None' }, { value: 'luminance', label: 'Luminance' }, { value: 'color', label: 'Color' }]} />
      )}
      {rg.kind === 'luminance' && <>
        <Slider label="From" value={rg.lo} min={0} max={100} signed={false} track="linear-gradient(90deg,#000,#fff)" onChange={(v) => updateMask(mask.id, (m) => { m.range.lo = Math.min(v, m.range.hi); })} onCommit={() => commit('Luminance range')} />
        <Slider label="To" value={rg.hi} min={0} max={100} def={100} signed={false} track="linear-gradient(90deg,#000,#fff)" onChange={(v) => updateMask(mask.id, (m) => { m.range.hi = Math.max(v, m.range.lo); })} onCommit={() => commit('Luminance range')} />
        <Slider label="Smoothness" value={rg.smooth} min={0} max={100} def={20} signed={false} track="start" onChange={(v) => updateMask(mask.id, (m) => { m.range.smooth = v; })} onCommit={() => commit('Luminance range')} />
      </>}
      {rg.kind === 'color' && <>
        <div className="grp-row">
          <span className="swatch-lg" style={{ background: `hsl(${rg.hue} 60% 50%)` }} aria-hidden="true" />
          <button type="button" className="btn btn-secondary btn-sm" aria-pressed={picking} onClick={() => useEditor.getState().setPicking(!picking)}><Icon name="pipette" size={14} />Pick color</button>
        </div>
        <Slider label="Hue" value={rg.hue} min={0} max={359} signed={false} track="linear-gradient(90deg,hsl(0 60% 50%),hsl(60 60% 50%),hsl(120 60% 50%),hsl(180 60% 50%),hsl(240 60% 50%),hsl(300 60% 50%),hsl(360 60% 50%))"
          onChange={(v) => updateMask(mask.id, (m) => { m.range.hue = v; })} onCommit={() => commit('Color range')} />
        <Slider label="Range" value={rg.hueRange} min={2} max={180} def={30} signed={false} track="start" onChange={(v) => updateMask(mask.id, (m) => { m.range.hueRange = v; })} onCommit={() => commit('Color range')} />
        <Slider label="Min saturation" value={rg.satMin} min={0} max={100} def={10} signed={false} track="start" onChange={(v) => updateMask(mask.id, (m) => { m.range.satMin = v; })} onCommit={() => commit('Color range')} />
      </>}
    </div>
  );
}

