'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import { Folder, FolderPlus, Ungroup } from 'lucide-react';
import { Icon } from '@/components/ui/Icon';
import { addAdjustment, addMask, createGroup, deleteGroup, toggleMaskLink, updateSmartFilter, placeLayer, groupLayer, ungroup, updateGroup, deleteLayer, deleteMask, duplicateLayer, invertMask, newLayer, selectLayerPixels, setActive, toggleClip, updateLayer } from '@/lib/compose/actions';
import { ADJUSTMENTS, curveLut, defaultAdjustment, labelOf, type Adjustment } from '@/lib/compose/adjust';
import { BLEND_MODES, activeLayer, ctx2d, isRaster, renderShape, renderText, replaceLayer, type BlendMode, type Doc, type Layer, type LayerGroup, type ShapeLayer, type TextLayer } from '@/lib/compose/doc';
import { drawChecker } from '@/lib/compose/render';
import { useCompose, useComposePrefs } from '@/lib/compose/store';
import { useComposeUI } from '@/lib/compose/ui';
import { Check, ColorField, ColorSwatch, NumberBox, Select, Slider as UISlider } from './Controls';

export const FONTS = ['Inter Tight', 'Georgia', 'Times New Roman', 'Arial', 'Helvetica', 'Courier New', 'Impact', 'Trebuchet MS'];
import type { IconName } from '@/components/ui/icon-data';

const S = () => useCompose.getState();

/** Live edits: patch while dragging, one history step when the gesture ends. */
function useLive(label: string) {
  const start = useRef<Doc | null>(null);
  return {
    set(fn: (d: Doc) => Doc) {
      const d = S().doc;
      if (!d) return;
      if (!start.current) start.current = d;
      S().patch(fn(d));
    },
    end() {
      const s = start.current, now = S().doc;
      start.current = null;
      if (s && now && s !== now) { useCompose.setState({ doc: s }); S().commit(now, label); }
    },
  };
}

function Thumb({ source, mask }: { source: HTMLCanvasElement | null; mask?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const g = ctx2d(c);
    g.clearRect(0, 0, c.width, c.height);
    if (!source) return;
    const k = Math.min(c.width / source.width, c.height / source.height);
    const w = source.width * k, h = source.height * k, x = (c.width - w) / 2, y = (c.height - h) / 2;
    if (mask) { g.fillStyle = '#000'; g.fillRect(x, y, w, h); } else drawChecker(g, x, y, w, h, 4);
    g.drawImage(source, x, y, w, h);
  }, [source, mask]);
  return <canvas ref={ref} width={64} height={64} className="cx-thumb" aria-hidden="true" />;
}

// ---------------------------------------------------------------------------
// Layers

export function LayersPanel() {
  const doc = useCompose((s) => s.doc);
  const maskEdit = useCompose((s) => s.maskEdit);
  const [renaming, setRenaming] = useState<string | null>(null);
  const adjMenu = useComposeUI((s) => s.menu?.kind === 'adjustments');
  const [dragId, setDragId] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ key: string; pos?: 'above' | 'below' | 'into' } | null>(null);
  const dragging = useRef<{ id: string; x: number; y: number; moving: boolean } | null>(null);
  const [closedGroups, setClosedGroups] = useState<string[]>([]);
  const live = useLive('Layer opacity');
  if (!doc) return null;
  const active = activeLayer(doc);
  const list = [...doc.layers].reverse();
  /** What is under the pointer while a layer is dragged: a row half, a group, or a footer button. */
  function dropAt(x: number, y: number): { key: string; pos?: 'above' | 'below' | 'into' } | null {
    const el = document.elementFromPoint(x, y);
    const zone = el?.closest<HTMLElement>('[data-layer-zone]');
    if (zone) return { key: zone.dataset.layerZone! };
    const head = el?.closest<HTMLElement>('[data-group-head]');
    if (head) return { key: head.dataset.groupHead!, pos: 'into' };
    const row = el?.closest<HTMLElement>('[data-layer-row]');
    if (!row) return null;
    const r = row.getBoundingClientRect();
    return { key: row.dataset.layerRow!, pos: y < r.top + r.height / 2 ? 'above' : 'below' };
  }
  /** Drag a layer row by pointer: a line shows where it will land. A press without movement stays a click. */
  function startDrag(e: React.PointerEvent<HTMLElement>, id: string) {
    if (e.button !== 0 || (e.target as Element).closest('input, .cx-eye, .cx-mask-link')) return;
    dragging.current = { id, x: e.clientX, y: e.clientY, moving: false };
    const move = (ev: PointerEvent) => {
      const dr = dragging.current;
      if (!dr) return;
      if (!dr.moving && Math.hypot(ev.clientX - dr.x, ev.clientY - dr.y) < 5) return;
      if (!dr.moving) { dr.moving = true; setDragId(dr.id); document.body.style.cursor = 'grabbing'; }
      ev.preventDefault();
      const t = dropAt(ev.clientX, ev.clientY);
      setDrop((prev) => (prev?.key === t?.key && prev?.pos === t?.pos ? prev : t));
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      const dr = dragging.current;
      dragging.current = null;
      document.body.style.removeProperty('cursor');
      setDragId(null); setDrop(null);
      if (!dr?.moving || ev.type === 'pointercancel') return;
      // swallow the click that follows the drag
      window.addEventListener('click', (c) => { c.stopPropagation(); c.preventDefault(); }, { capture: true, once: true });
      const t = dropAt(ev.clientX, ev.clientY);
      if (!t || t.key === dr.id) return;
      if (t.key === 'trash') deleteLayer(dr.id);
      else if (t.key === 'new-group') createGroup(dr.id);
      else if (t.pos === 'into') { groupLayer(dr.id, t.key); setClosedGroups((prev) => prev.filter((g) => g !== t.key)); }
      else placeLayer(dr.id, t.key, t.pos!);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }
  function groupRow(group: LayerGroup) {
    const open = !closedGroups.includes(group.id);
    return <li key={group.id} role="group" aria-label={group.name} className="cx-layer-group">
      <div className="cx-group-head" data-group-head={group.id} data-drop={drop?.key === group.id ? 'into' : undefined}
        onContextMenu={(event) => { event.preventDefault(); useComposeUI.getState().setMenu({ kind: 'layerGroup', id: group.id, x: event.clientX, y: event.clientY, doc: null }); }}>
        <button className="cx-eye" type="button" aria-label={`${group.visible ? 'Hide' : 'Show'} ${group.name}`}
          onClick={() => updateGroup(group.id, { visible: !group.visible })}><Icon name={group.visible ? 'eye' : 'eyeSlash'} size={14} /></button>
        <button type="button" className="cx-group-open" aria-expanded={open} title={open ? 'Collapse group' : 'Expand group'}
          onClick={() => setClosedGroups((prev) => open ? [...prev, group.id] : prev.filter((id) => id !== group.id))}>
          <Icon name={open ? 'caretDown' : 'caretRight'} size={12} /><Folder size={15} aria-hidden="true" />
          <span>{group.name}</span>
        </button>
        <button type="button" className="cx-eye" aria-label={`Ungroup ${group.name}`} title="Ungroup layers" onClick={() => ungroup(group.id)}>
          <Ungroup size={14} aria-hidden="true" />
        </button>
        <button type="button" className="cx-eye" aria-label={`Delete ${group.name} and its layers`} title="Delete group and its layers. Right-click for more."
          onClick={() => deleteGroup(group.id, true)}><Icon name="trash" size={14} /></button>
      </div>
      {open && <ul role="none">{list.filter((layer) => layer.groupId === group.id).map(layerRow)}</ul>}
    </li>;
  }
  function layerRow(l: Layer) {
          const isActive = l.id === doc!.activeId;
          return (
            <Fragment key={l.id}>
            <li role="option" aria-selected={isActive} className={`cx-layer ${isActive ? 'is-active' : ''} ${l.clip ? 'is-clipped' : ''}`}
              data-child={!!l.groupId || undefined} data-layer-row={l.id} data-drop={drop?.key === l.id ? drop.pos : undefined}
              data-dragging={dragId === l.id || undefined}
              onPointerDown={(e) => startDrag(e, l.id)}
              onClick={() => setActive(l.id)}
              onContextMenu={(e) => { e.preventDefault(); setActive(l.id); useComposeUI.getState().setMenu({ kind: 'layer', id: l.id, x: e.clientX, y: e.clientY, doc: null }); }}>
              <button type="button" className="cx-eye" aria-label={l.visible ? `Hide ${l.name}` : `Show ${l.name}`} aria-pressed={l.visible}
                onClick={(e) => { e.stopPropagation(); updateLayer(l.id, { visible: !l.visible }, l.visible ? 'Hide layer' : 'Show layer'); }}>
                <Icon name={l.visible ? 'eye' : 'eyeSlash'} size={14} />
              </button>
              {l.clip && <Icon name="clip" size={12} className="cx-clip-mark" />}
              <button type="button" className={`cx-thumb-btn ${isActive && !maskEdit ? 'is-target' : ''}`} aria-label={`Edit ${l.name} pixels. Ctrl-click to select its pixels.`}
                onClick={(e) => { e.stopPropagation(); if (e.ctrlKey || e.metaKey) { selectLayerPixels(l.id); return; } setActive(l.id); S().setMaskEdit(false); }}>
                {l.kind === 'pixel' && l.smart && <span className="cx-smart-badge" title="Smart object: transforms and filters never lose quality" aria-hidden="true"><Icon name="stack" size={9} /></span>}
                {isRaster(l) ? <Thumb source={l.canvas} /> : <span className="cx-adj-thumb"><Icon name={(ADJUSTMENTS.find((a) => a.kind === l.adjust.kind)?.icon ?? 'adjustLayer') as IconName} size={16} /></span>}
              </button>
              {l.mask && <button type="button" className="cx-mask-link" aria-pressed={l.mask.linked !== false}
                aria-label={l.mask.linked === false ? `Link ${l.name} and its mask` : `Unlink ${l.name} from its mask`}
                title={l.mask.linked === false ? 'Mask unlinked: moves on its own. Click to link' : 'Mask linked: moves with the layer. Click to unlink'}
                onClick={(e) => { e.stopPropagation(); toggleMaskLink(l.id); }}>
                <Icon name="link" size={11} />
              </button>}
              {l.mask && (
                <button type="button" className={`cx-thumb-btn ${isActive && (maskEdit || l.kind === 'adjust') ? 'is-target' : ''} ${l.mask.enabled ? '' : 'is-off'}`} aria-label={`Edit ${l.name} mask`}
                  onClick={(e) => { e.stopPropagation(); setActive(l.id); S().setMaskEdit(true); }}>
                  <Thumb source={l.mask.canvas} mask />
                </button>
              )}
              {renaming === l.id ? (
                <input className="cx-rename" defaultValue={l.name} autoFocus aria-label="Layer name"
                  onClick={(e) => e.stopPropagation()}
                  onBlur={(e) => { setRenaming(null); const v = e.target.value.trim(); if (v && v !== l.name) updateLayer(l.id, { name: v }, 'Rename layer'); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setRenaming(null); }} />
              ) : (
                <span className="cx-layer-name" onDoubleClick={(e) => { e.stopPropagation(); setRenaming(l.id); }}>{l.name}</span>
              )}
              <span className="cx-layer-marks">
                {Object.values(l.styles).some(Boolean) && <span title="Layer style" className="cx-fx">fx</span>}
                {l.locked && <Icon name="lock" size={12} />}
              </span>
            </li>
            {l.kind === 'pixel' && !!l.smart?.filters.length && <li role="none" className="cx-smart-filters" data-child={!!l.groupId || undefined}>
              <span className="cx-smart-title muted">Smart filters</span>
              <ul role="none">
                {[...l.smart.filters].reverse().map((f) => <li key={f.id} className="cx-smart-filter">
                  <button type="button" className="cx-eye" aria-pressed={f.visible} aria-label={`${f.visible ? 'Hide' : 'Show'} ${f.label}`}
                    onClick={() => updateSmartFilter(l.id, f.id, { visible: !f.visible })}><Icon name={f.visible ? 'eye' : 'eyeSlash'} size={13} /></button>
                  <span className={f.visible ? '' : 'muted'}>{f.label}</span>
                  <button type="button" className="cx-eye" aria-label={`Delete ${f.label}`} title="Delete smart filter"
                    onClick={() => updateSmartFilter(l.id, f.id, { remove: true })}><Icon name="trash" size={13} /></button>
                </li>)}
              </ul>
            </li>}
            </Fragment>
          );
  }
  return (
    <section className="cx-layers" aria-label="Layers">
      <div className="cx-layer-props">
        <Select label="Blend mode" className="cx-blend" value={active?.blend ?? 'normal'} disabled={!active}
          options={BLEND_MODES.map(([id, label]) => ({ value: id, label }))}
          onChange={(v) => active && updateLayer(active.id, { blend: v as BlendMode }, 'Blend mode')} />
        <NumberBox label="Opacity" min={0} max={100} suffix="%" width={62} value={active?.opacity ?? 100} disabled={!active}
          onChange={(v) => { if (active) live.set((d) => replaceLayer(d, active.id, { opacity: v })); }} onCommit={() => live.end()} />
        <button type="button" className="icon-btn" aria-label={active?.locked ? 'Unlock layer' : 'Lock layer'} aria-pressed={!!active?.locked} title="Lock layer" disabled={!active}
          onClick={() => active && updateLayer(active.id, { locked: !active.locked }, active.locked ? 'Unlock layer' : 'Lock layer')}>
          <Icon name={active?.locked ? 'lock' : 'unlock'} size={15} />
        </button>
      </div>
      <ul className="cx-layer-list" role="listbox" aria-label="Layers, top first">
        {list.map((layer) => {
          const group = layer.groupId && doc.groups?.find((g) => g.id === layer.groupId);
          if (!group) return layerRow(layer);
          return list.find((l) => l.groupId === group.id)?.id === layer.id ? groupRow(group) : null;
        })}
        {(doc.groups ?? []).filter((group) => !list.some((layer) => layer.groupId === group.id)).map(groupRow)}
      </ul>
      <div className="cx-layer-foot" role="toolbar" aria-label="Layer actions">
        <button type="button" className="icon-btn" aria-label="Layer style" title="Layer style" disabled={!active || !isRaster(active)} onClick={() => useComposeUI.getState().setDialog({ id: 'layerStyle', tab: 'shadow' })}><span className="cx-fx">fx</span></button>
        <button type="button" className="icon-btn" aria-label="Add layer mask" title="Add layer mask (from the selection when there is one)" disabled={!active || !!active.mask}
          onClick={() => addMask(doc.selection ? 'selection' : 'reveal')}><Icon name="masks" size={16} /></button>
        <div className="cx-adj-pop">
          <button type="button" className="icon-btn" aria-label="New adjustment layer" title="New adjustment layer" aria-haspopup="menu" aria-expanded={adjMenu}
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              useComposeUI.getState().setMenu(adjMenu ? null : { kind: 'adjustments', x: rect.left, y: rect.top, doc: null });
            }}><Icon name="adjustLayer" size={16} /></button>
        </div>
        <button type="button" className="icon-btn" aria-label="Clipping mask" title="Clip to the layer below (Ctrl Alt G)" aria-pressed={!!active?.clip} disabled={!active} onClick={toggleClip}><Icon name="clip" size={16} /></button>
        <button type="button" className="icon-btn" aria-label="Duplicate layer" title="Duplicate layer (Ctrl J)" disabled={!active} onClick={duplicateLayer}><Icon name="duplicate" size={16} /></button>
        <button type="button" className="icon-btn" aria-label="New layer" title="New layer (Ctrl Shift N)" onClick={newLayer}><Icon name="newLayer" size={16} /></button>
        <button type="button" className="icon-btn" aria-label="New layer group" title="New group, or drop a layer here to group it"
          data-layer-zone="new-group" data-drop={drop?.key === 'new-group' ? 'into' : undefined} onClick={() => createGroup()}><FolderPlus size={16} aria-hidden="true" /></button>
        <button type="button" className="icon-btn" aria-label="Delete layer" title="Delete the selected or dropped layer"
          data-layer-zone="trash" data-drop={drop?.key === 'trash' ? 'into' : undefined} disabled={(!active && !dragId) || doc.layers.length < 2} onClick={() => deleteLayer()}><Icon name="trash" size={16} /></button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// History

export function HistoryPanel() {
  const past = useCompose((s) => s.past), label = useCompose((s) => s.label), future = useCompose((s) => s.future);
  const ref = useRef<HTMLOListElement>(null);
  useEffect(() => { ref.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); }, [past.length]);
  const all = [...past.map((p) => p.label), label, ...future.map((f) => f.label)];
  return (
    <ol className="cx-history" ref={ref} aria-label="History">
      {all.map((l, i) => (
        <li key={i}>
          <button type="button" className={`cx-history-item ${i > past.length ? 'is-future' : ''}`} aria-current={i === past.length ? 'step' : undefined} onClick={() => S().jump(i)}>
            <Icon name="history" size={13} />{l}
          </button>
        </li>
      ))}
    </ol>
  );
}

// ---------------------------------------------------------------------------
// Adjustments grid

export function AdjustmentsPanel() {
  return (
    <div className="cx-adjust-grid" role="toolbar" aria-label="Add an adjustment layer">
      {ADJUSTMENTS.map((a) => (
        <button key={a.kind} type="button" className="cx-adjust-btn" title={`${a.label}: add an adjustment layer`} aria-label={`Add ${a.label} layer`}
          onClick={() => { addAdjustment(a.kind); useComposePrefs.getState().revealPanel('properties'); }}>
          <Icon name={a.icon as IconName} size={18} />
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Properties

function Slider({ label, value, min, max, step = 1, onChange, onEnd, suffix = '' }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; onEnd: () => void; suffix?: string }) {
  const digits = step < 1 ? Math.min(3, String(step).split('.')[1]?.length ?? 2) : 0;
  return <UISlider label={suffix ? `${label} (${suffix})` : label} ariaLabel={label} value={value} min={min} max={max} step={step} digits={digits}
    def={min < 0 ? 0 : min} signed={min < 0} track={min < 0 ? 'center' : 'start'} onChange={onChange} onCommit={() => onEnd()} />;
}

function CurveBox({ points, onChange, onEnd }: { points: [number, number][]; onChange: (p: [number, number][]) => void; onEnd: () => void }) {
  const ref = useRef<SVGSVGElement>(null);
  const drag = useRef<number | null>(null);
  const lut = curveLut(points);
  const path = Array.from({ length: 64 }, (_, i) => { const x = i * 255 / 63; return `${i ? 'L' : 'M'}${x},${255 - lut[Math.round(x)]}`; }).join('');
  const at = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return [Math.round(Math.max(0, Math.min(255, (e.clientX - r.left) / r.width * 255))), Math.round(Math.max(0, Math.min(255, 255 - (e.clientY - r.top) / r.height * 255)))] as [number, number]; };
  return (
    <svg ref={ref} className="cx-curve" viewBox="0 0 255 255" role="img" aria-label="Curve. Click to add a point, drag to move, double-click a point to remove it."
      onPointerDown={(e) => {
        (e.target as Element).setPointerCapture?.(e.pointerId);
        const p = at(e);
        let i = points.findIndex(([x, y]) => Math.hypot(x - p[0], y - p[1]) < 12);
        if (i < 0) { const next = [...points, p].sort((a, b) => a[0] - b[0]); i = next.findIndex((q) => q === p); onChange(next); }
        drag.current = i;
      }}
      onPointerMove={(e) => {
        if (drag.current === null) return;
        const p = at(e), i = drag.current;
        const next = points.map((q, j) => (j === i ? [i === 0 ? Math.min(p[0], points[1]?.[0] - 1) : i === points.length - 1 ? Math.max(p[0], points[i - 1][0] + 1) : Math.max(points[i - 1][0] + 1, Math.min(points[i + 1][0] - 1, p[0])), p[1]] as [number, number] : q));
        onChange(next);
      }}
      onPointerUp={() => { drag.current = null; onEnd(); }}
      onDoubleClick={(e) => { const p = at(e as unknown as React.PointerEvent); const i = points.findIndex(([x, y]) => Math.hypot(x - p[0], y - p[1]) < 12); if (i > 0 && i < points.length - 1) { onChange(points.filter((_, j) => j !== i)); onEnd(); } }}>
      {[64, 128, 191].map((v) => <g key={v}><line x1={v} y1={0} x2={v} y2={255} /><line x1={0} y1={v} x2={255} y2={v} /></g>)}
      <line x1={0} y1={255} x2={255} y2={0} className="cx-curve-base" />
      <path d={path} className="cx-curve-line" />
      {points.map(([x, y], i) => <circle key={i} cx={x} cy={255 - y} r={5} />)}
    </svg>
  );
}

/** Controls for any adjustment. `onChange(next)` while editing, `onEnd()` when a gesture finishes. */
export function AdjustControls({ value, onChange, onEnd }: { value: Adjustment; onChange: (a: Adjustment) => void; onEnd: () => void }) {
  const [channel, setChannel] = useState<'rgb' | 'r' | 'g' | 'b'>('rgb');
  const sl = (label: string, key: string, min: number, max: number, step = 1, suffix = '') => (
    <Slider key={key} label={label} value={(value as unknown as Record<string, number>)[key]} min={min} max={max} step={step} suffix={suffix}
      onChange={(v) => onChange({ ...value, [key]: v } as Adjustment)} onEnd={onEnd} />
  );
  const tri = (label: string, key: 'shadows' | 'midtones' | 'highlights') => {
    const v = (value as Extract<Adjustment, { kind: 'colorBalance' }>)[key];
    return (
      <fieldset key={key} className="cx-fieldset"><legend>{label}</legend>
        {(['Cyan to red', 'Magenta to green', 'Yellow to blue'] as const).map((l, i) => (
          <Slider key={l} label={l} value={v[i]} min={-100} max={100} onChange={(n) => { const t = [...v] as [number, number, number]; t[i] = n; onChange({ ...value, [key]: t } as Adjustment); }} onEnd={onEnd} />
        ))}
      </fieldset>
    );
  };
  const bool = (label: string, key: string) => (
    <Check key={key} label={label} checked={!!(value as unknown as Record<string, boolean>)[key]} onChange={(c) => { onChange({ ...value, [key]: c } as Adjustment); onEnd(); }} />
  );
  const color = (label: string, key: string) => (
    <ColorField key={key} label={label} value={(value as unknown as Record<string, string>)[key]} onChange={(c) => onChange({ ...value, [key]: c } as Adjustment)} onCommit={onEnd} />
  );
  switch (value.kind) {
    case 'brightness': return <>{sl('Brightness', 'brightness', -150, 150)}{sl('Contrast', 'contrast', -50, 100)}</>;
    case 'levels': return <>{sl('Input black', 'inBlack', 0, 253)}{sl('Midtones (gamma)', 'gamma', 0.1, 9.99, 0.01)}{sl('Input white', 'inWhite', 2, 255)}{sl('Output black', 'outBlack', 0, 255)}{sl('Output white', 'outWhite', 0, 255)}</>;
    case 'curves': return (
      <>
        <div className="cx-seg" role="radiogroup" aria-label="Channel">
          {(['rgb', 'r', 'g', 'b'] as const).map((c) => <button key={c} type="button" role="radio" aria-checked={channel === c} onClick={() => setChannel(c)}>{c === 'rgb' ? 'RGB' : c.toUpperCase()}</button>)}
        </div>
        <CurveBox points={value[channel]} onChange={(p) => onChange({ ...value, [channel]: p })} onEnd={onEnd} />
      </>
    );
    case 'exposure': return <>{sl('Exposure', 'exposure', -5, 5, 0.01)}{sl('Offset', 'offset', -0.5, 0.5, 0.001)}{sl('Gamma', 'gamma', 0.1, 9.99, 0.01)}</>;
    case 'vibrance': return <>{sl('Vibrance', 'vibrance', -100, 100)}{sl('Saturation', 'saturation', -100, 100)}</>;
    case 'hueSat': return <>{bool('Colorize', 'colorize')}{sl('Hue', 'hue', -180, 180)}{sl('Saturation', 'saturation', -100, 100)}{sl('Lightness', 'lightness', -100, 100)}</>;
    case 'colorBalance': return <>{tri('Shadows', 'shadows')}{tri('Midtones', 'midtones')}{tri('Highlights', 'highlights')}{bool('Preserve luminosity', 'preserve')}</>;
    case 'bw': return <>{sl('Reds', 'reds', -200, 300)}{sl('Yellows', 'yellows', -200, 300)}{sl('Greens', 'greens', -200, 300)}{sl('Cyans', 'cyans', -200, 300)}{sl('Blues', 'blues', -200, 300)}{sl('Magentas', 'magentas', -200, 300)}{bool('Tint', 'tint')}{value.tint && color('Tint color', 'tintColor')}</>;
    case 'photoFilter': return <>{color('Filter color', 'color')}{sl('Density', 'density', 0, 100, 1, '%')}{bool('Preserve luminosity', 'preserve')}</>;
    case 'channelMixer': return (
      <>
        {bool('Monochrome', 'mono')}
        {(value.mono ? (['red'] as const) : (['red', 'green', 'blue'] as const)).map((out) => (
          <fieldset key={out} className="cx-fieldset"><legend>{value.mono ? 'Gray' : `${out[0].toUpperCase()}${out.slice(1)} output`}</legend>
            {(['Red', 'Green', 'Blue'] as const).map((src, i) => (
              <Slider key={src} label={src} value={value[out][i]} min={-200} max={200} suffix="%" onChange={(n) => { const t = [...value[out]] as [number, number, number]; t[i] = n; onChange({ ...value, [out]: t }); }} onEnd={onEnd} />
            ))}
          </fieldset>
        ))}
      </>
    );
    case 'invert': return <p className="muted">Inverts every color. No settings.</p>;
    case 'posterize': return sl('Levels', 'levels', 2, 255);
    case 'threshold': return sl('Threshold level', 'level', 1, 255);
    case 'gradientMap': return <>{color('Shadows', 'from')}{color('Highlights', 'to')}{bool('Reverse', 'reverse')}</>;
    case 'selectiveColor': return (
      <>
        <div className="cx-choice"><span>Colors</span>
          <Select label="Colors" value={value.target} onChange={(t) => { onChange({ ...value, target: t }); onEnd(); }}
            options={(['reds', 'yellows', 'greens', 'cyans', 'blues', 'magentas'] as const).map((t) => ({ value: t, label: t[0].toUpperCase() + t.slice(1) }))} />
        </div>
        {sl('Cyan', 'cyan', -100, 100, 1, '%')}{sl('Magenta', 'magenta', -100, 100, 1, '%')}{sl('Yellow', 'yellow', -100, 100, 1, '%')}{sl('Black', 'black', -100, 100, 1, '%')}
      </>
    );
  }
}

export function TextProps({ layer }: { layer: TextLayer }) {
  const live = useLive('Edit text');
  const tool = useCompose((s) => s.tool);
  const set = (patch: Partial<TextLayer['text']>) => live.set((d) => {
    const l = d.layers.find((x) => x.id === layer.id) as TextLayer;
    const text = { ...l.text, ...patch };
    return replaceLayer(d, l.id, { text, canvas: renderText(text), name: patch.content !== undefined ? (text.content.split('\n')[0].slice(0, 40) || 'Text') : l.name } as Partial<Layer>);
  });
  const t = layer.text;
  return (
    <div className="cx-props-group">
      <label className="cx-textarea"><span>Text</span>
        <textarea value={t.content} rows={3} autoFocus={tool === 'text'} onChange={(e) => set({ content: e.target.value })} onBlur={live.end} />
      </label>
      <div className="cx-choice"><span>Font</span>
        <Select label="Font" value={t.font} options={FONTS} onChange={(f) => { set({ font: f }); live.end(); }} />
      </div>
      <Slider label="Size" value={t.size} min={6} max={800} suffix="px" onChange={(v) => set({ size: v })} onEnd={live.end} />
      <Slider label="Weight" value={t.weight} min={100} max={900} step={100} onChange={(v) => set({ weight: v })} onEnd={live.end} />
      <Slider label="Line height" value={t.leading} min={0.6} max={3} step={0.05} onChange={(v) => set({ leading: v })} onEnd={live.end} />
      <Slider label="Tracking" value={t.tracking} min={-200} max={800} onChange={(v) => set({ tracking: v })} onEnd={live.end} />
      <div className="cx-row">
        <ColorField label="Color" value={t.color} onChange={(c) => set({ color: c })} onCommit={live.end} />
        <div className="cx-seg" role="radiogroup" aria-label="Alignment">
          {(['left', 'center', 'right'] as const).map((a) => <button key={a} type="button" role="radio" aria-checked={t.align === a} aria-label={`Align ${a}`} onClick={() => { set({ align: a }); live.end(); }}><Icon name={a === 'left' ? 'alignLeft' : a === 'center' ? 'alignCenter' : 'alignRight'} size={14} /></button>)}
        </div>
        <button type="button" className="icon-btn" aria-pressed={t.italic} aria-label="Italic" onClick={() => { set({ italic: !t.italic }); live.end(); }}><Icon name="italic" size={14} /></button>
      </div>
    </div>
  );
}

function ShapeProps({ layer }: { layer: ShapeLayer }) {
  const live = useLive('Edit shape');
  const set = (patch: Partial<ShapeLayer['shape']>) => live.set((d) => {
    const l = d.layers.find((x) => x.id === layer.id) as ShapeLayer;
    const shape = { ...l.shape, ...patch };
    return replaceLayer(d, l.id, { shape, canvas: renderShape(shape) } as Partial<Layer>);
  });
  const s = layer.shape;
  return (
    <div className="cx-props-group">
      {s.type !== 'line' && <>
        <Slider label="Width" value={Math.abs(s.w)} min={1} max={10000} suffix="px" onChange={(v) => set({ w: v })} onEnd={live.end} />
        <Slider label="Height" value={Math.abs(s.h)} min={1} max={10000} suffix="px" onChange={(v) => set({ h: v })} onEnd={live.end} />
      </>}
      {s.type === 'rect' && <Slider label="Corner radius" value={s.radius} min={0} max={1000} suffix="px" onChange={(v) => set({ radius: v })} onEnd={live.end} />}
      <Slider label="Stroke width" value={s.strokeWidth} min={0} max={200} suffix="px" onChange={(v) => set({ strokeWidth: v })} onEnd={live.end} />
      <div className="cx-row">
        {s.type !== 'line' && <Check label="Fill" checked={!!s.fill} onChange={(c) => { set({ fill: c ? (s.fill ?? S().fg) : null }); live.end(); }} />}
        {s.fill && <ColorSwatch label="Fill color" value={s.fill} onChange={(c) => set({ fill: c })} onCommit={live.end} />}
        <Check label="Stroke" checked={!!s.stroke} onChange={(c) => { set({ stroke: c ? (s.stroke ?? S().bg) : null }); live.end(); }} />
        {s.stroke && <ColorSwatch label="Stroke color" value={s.stroke} onChange={(c) => set({ stroke: c })} onCommit={live.end} />}
      </div>
    </div>
  );
}

export function PropertiesPanel() {
  const doc = useCompose((s) => s.doc);
  const live = useLive('Edit adjustment');
  const pos = useLive('Move');
  if (!doc) return null;
  const l = activeLayer(doc);
  if (!l) return <p className="cx-empty muted">No layer selected.</p>;
  return (
    <div className="cx-props">
      {(() => { const kind = l.kind === 'adjust' ? labelOf(l.adjust.kind) : l.kind === 'text' ? 'Type layer' : l.kind === 'shape' ? 'Shape layer' : 'Pixel layer'; return <h3 className="cx-props-title">{kind}{l.name !== kind && <span className="muted"> · {l.name}</span>}</h3>; })()}
      {l.kind === 'adjust' && (
        <div className="cx-props-group">
          <AdjustControls value={l.adjust} onChange={(a) => live.set((d) => replaceLayer(d, l.id, { adjust: a } as Partial<Layer>))} onEnd={live.end} />
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => updateLayer(l.id, { adjust: defaultAdjustment(l.adjust.kind) } as Partial<Layer>, 'Reset adjustment')}><Icon name="reset" size={14} />Reset</button>
        </div>
      )}
      {l.kind === 'text' && <TextProps layer={l} />}
      {l.kind === 'shape' && <ShapeProps layer={l} />}
      {isRaster(l) && (
        <div className="cx-props-group cx-row">
          <NumberBox label="X" width={68} suffix="px" value={Math.round(l.x)} onChange={(v) => pos.set((d) => replaceLayer(d, l.id, { x: v } as Partial<Layer>))} onCommit={() => pos.end()} />
          <NumberBox label="Y" width={68} suffix="px" value={Math.round(l.y)} onChange={(v) => pos.set((d) => replaceLayer(d, l.id, { y: v } as Partial<Layer>))} onCommit={() => pos.end()} />
          <span className="mono muted">{l.canvas.width} × {l.canvas.height}</span>
        </div>
      )}
      {isRaster(l) && (
        <div className="cx-props-group">
          <span className="cx-props-label">Layer style</span>
          <div className="cx-row">
            {(['shadow', 'stroke', 'glow'] as const).map((k) => (
              <button key={k} type="button" className={`btn btn-sm ${l.styles[k] ? 'btn-secondary' : 'btn-quiet'}`} onClick={() => useComposeUI.getState().setDialog({ id: 'layerStyle', tab: k })}>
                {k === 'shadow' ? 'Drop shadow' : k === 'stroke' ? 'Stroke' : 'Outer glow'}{l.styles[k] ? ' ✓' : ''}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="cx-props-group">
        <span className="cx-props-label">Mask</span>
        {l.mask ? (
          <div className="cx-row">
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => updateLayer(l.id, { mask: { ...l.mask!, enabled: !l.mask!.enabled } }, l.mask!.enabled ? 'Disable mask' : 'Enable mask')}>{l.mask.enabled ? 'Disable' : 'Enable'}</button>
            <button type="button" className="btn btn-quiet btn-sm" onClick={invertMask}>Invert</button>
            {isRaster(l) && <button type="button" className="btn btn-quiet btn-sm" onClick={() => deleteMask(true)}>Apply</button>}
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => deleteMask(false)}>Delete</button>
          </div>
        ) : (
          <div className="cx-row">
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => addMask('reveal')}>Reveal all</button>
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => addMask('hide')}>Hide all</button>
            {doc.selection && <button type="button" className="btn btn-quiet btn-sm" onClick={() => addMask('selection')}>From selection</button>}
          </div>
        )}
      </div>
    </div>
  );
}
