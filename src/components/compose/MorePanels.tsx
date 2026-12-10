'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import type { IconName } from '@/components/ui/icon-data';
import * as A from '@/lib/compose/actions';
import { activeLayer, ctx2d, type TextLayer } from '@/lib/compose/doc';
import { thumbnail } from '@/lib/compose/render';
import { useCompose } from '@/lib/compose/store';
import { useComposeUI } from '@/lib/compose/ui';
import type { PanelGroup } from '@/lib/compose/workspace-layout';
import { FONTS, TextProps } from './Panels';
import { NumberBox, Select } from './Controls';

const S = () => useCompose.getState();
const UI = () => useComposeUI.getState();

export const panelIcons: Record<PanelGroup, IconName> = {
  navigator: 'navigator', histogram: 'scopes', info: 'info', color: 'palette', swatches: 'grid',
  brush: 'brush', character: 'text', properties: 'sliders', adjustments: 'adjustLayer',
  layers: 'layers', channels: 'stack', paths: 'pen', history: 'history', groups: 'folder',
};

// ---------------------------------------------------------------------------
// Groups: every layer group in one list, with delete and merge

export function GroupsPanel() {
  const doc = useCompose((s) => s.doc);
  const [renaming, setRenaming] = useState<string | null>(null);
  if (!doc) return <p className="cx-empty muted">Open a document to see its groups.</p>;
  const groups = [...(doc.groups ?? [])].reverse();
  const activeGroup = activeLayer(doc)?.groupId;
  return (
    <div className="cx-groups">
      {!groups.length && <p className="cx-empty muted">No groups yet. Group layers to organise them, then manage the groups here.</p>}
      <ul className="cx-group-list" aria-label="Layer groups">
        {groups.map((g) => {
          const count = doc.layers.filter((l) => l.groupId === g.id).length;
          return <li key={g.id} className={`cx-group-item ${activeGroup === g.id ? 'is-active' : ''}`}
            onContextMenu={(e) => { e.preventDefault(); UI().setMenu({ kind: 'layerGroup', id: g.id, x: e.clientX, y: e.clientY, doc: null }); }}>
            <button type="button" className="cx-eye" aria-label={`${g.visible ? 'Hide' : 'Show'} ${g.name}`} title={g.visible ? 'Hide group' : 'Show group'}
              onClick={() => A.updateGroup(g.id, { visible: !g.visible })}><Icon name={g.visible ? 'eye' : 'eyeSlash'} size={14} /></button>
            {renaming === g.id ? (
              <input className="cx-rename" defaultValue={g.name} autoFocus aria-label="Group name"
                onBlur={(e) => { setRenaming(null); const v = e.target.value.trim(); if (v && v !== g.name) A.updateGroup(g.id, { name: v }); }}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setRenaming(null); }} />
            ) : (
              <button type="button" className="cx-group-name" title="Select group. Double-click to rename."
                onClick={() => A.selectGroup(g.id)} onDoubleClick={() => setRenaming(g.id)}>
                <Icon name="folder" size={14} /><span>{g.name}</span><span className="cx-count mono">{count}</span>
              </button>
            )}
            <button type="button" className="cx-eye" aria-label={`Group options for ${g.name}`} title="Group options"
              onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); UI().setMenu({ kind: 'layerGroup', id: g.id, x: r.right, y: r.bottom + 4, doc: null, align: 'left' }); }}>
              <Icon name="dots" size={14} /></button>
            <button type="button" className="cx-eye" aria-label={`Delete ${g.name} and its layers`} title="Delete group and its layers"
              onClick={() => A.deleteGroup(g.id, true)}><Icon name="trash" size={14} /></button>
          </li>;
        })}
      </ul>
      <div className="cx-layer-foot" role="toolbar" aria-label="Group actions">
        <button type="button" className="icon-btn" title="New group" aria-label="New group" onClick={() => A.createGroup()}><Icon name="folder" size={16} /></button>
        <button type="button" className="icon-btn" title="Group the selected layer" aria-label="Group the selected layer" disabled={!doc.activeId}
          onClick={() => doc.activeId && A.createGroup(doc.activeId)}><Icon name="plus" size={16} /></button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Channels: composite and per-channel thumbnails; click to view, Ctrl-click to load as a selection

const CHANNELS = [
  { id: 'rgb', label: 'RGB', key: '2' }, { id: 'r', label: 'Red', key: '3' }, { id: 'g', label: 'Green', key: '4' },
  { id: 'b', label: 'Blue', key: '5' }, { id: 'a', label: 'Transparency', key: '' },
] as const;

function ChannelThumb({ source, channel }: { source: HTMLCanvasElement | null; channel: typeof CHANNELS[number]['id'] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !source) return;
    const k = Math.min(c.width / source.width, c.height / source.height);
    const w = Math.round(source.width * k), h = Math.round(source.height * k);
    const g = ctx2d(c);
    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(source, (c.width - w) / 2, (c.height - h) / 2, w, h);
    if (channel === 'rgb') return;
    const img = g.getImageData(0, 0, c.width, c.height), d = img.data;
    const o = { r: 0, g: 1, b: 2, a: 3 }[channel];
    for (let i = 0; i < d.length; i += 4) { const v = d[i + o]; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = d[i + 3] ? 255 : 0; }
    g.putImageData(img, 0, 0);
  }, [source, channel]);
  return <canvas ref={ref} width={48} height={36} className="cx-thumb cx-channel-thumb" aria-hidden="true" />;
}

export function ChannelsPanel() {
  const doc = useCompose((s) => s.doc);
  const [d, setD] = useState(doc);
  useEffect(() => { const t = setTimeout(() => setD(doc), 300); return () => clearTimeout(t); }, [doc]);
  const thumb = useMemo(() => (d ? thumbnail({ ...d, selection: null }, 96) : null), [d]);
  if (!doc) return <p className="cx-empty muted">Open a document to see its channels.</p>;
  return (
    <div className="cx-channels">
      <ul className="cx-group-list" aria-label="Channels">
        {CHANNELS.map((c) => (
          <li key={c.id} className="cx-group-item">
            <button type="button" className="cx-group-name" title={`Load ${c.label.toLowerCase()} as a selection. Shift-click adds, Alt-click subtracts.`}
              onClick={(e) => A.loadChannel(c.id, e.shiftKey ? 'add' : e.altKey ? 'subtract' : 'new')}>
              <ChannelThumb source={thumb} channel={c.id} />
              <span>{c.label}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="cx-hint muted">Click a channel to load it as a selection. Bright pixels are selected.</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Paths: the current pen path and what to do with it

export function PathsPanel() {
  const path = useComposeUI((s) => s.path);
  const doc = useCompose((s) => s.doc);
  if (!doc) return <p className="cx-empty muted">Open a document to draw paths.</p>;
  const ready = !!path && path.pts.length > 1;
  return (
    <div className="cx-paths">
      {path && path.pts.length ? (
        <div className="cx-group-item is-active">
          <span className="cx-group-name"><Icon name="pen" size={14} /><span>Work path</span>
            <span className="cx-count mono">{path.pts.length} pts{path.closed ? ' · closed' : ''}</span></span>
          <button type="button" className="cx-eye" aria-label="Delete path" title="Delete path" onClick={() => UI().setPath(null)}><Icon name="trash" size={14} /></button>
        </div>
      ) : (
        <p className="cx-empty muted">No path yet. Pick the Pen tool (P), click to add points and drag to bend curves.</p>
      )}
      <div className="cx-layer-foot" role="toolbar" aria-label="Path actions">
        <button type="button" className="icon-btn" title="Fill path with foreground color" aria-label="Fill path" disabled={!ready} onClick={() => path && A.fillPath(path)}><Icon name="bucket" size={16} /></button>
        <button type="button" className="icon-btn" title="Stroke path with the brush" aria-label="Stroke path" disabled={!ready} onClick={() => path && A.strokePath(path)}><Icon name="brush" size={16} /></button>
        <button type="button" className="icon-btn" title="Load path as a selection (Ctrl Enter)" aria-label="Path to selection" disabled={!ready} onClick={() => path && A.pathToSelection(path)}><Icon name="marquee" size={16} /></button>
        <button type="button" className="icon-btn" title="Make a shape layer from the path" aria-label="Shape from path" disabled={!ready} onClick={() => path && A.pathToShapeLayer(path)}><Icon name="polygon" size={16} /></button>
        <button type="button" className="icon-btn" title="Use the Pen tool" aria-label="Pen tool" onClick={() => S().setTool('pen')}><Icon name="pen" size={16} /></button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Character: text settings of the selected text layer, or of the next one you type


export function CharacterPanel() {
  const doc = useCompose((s) => s.doc);
  const opts = useCompose((s) => s.opts);
  const l = doc ? activeLayer(doc) : null;
  if (l?.kind === 'text') return <TextProps layer={l as TextLayer} />;
  return (
    <div className="cx-props-group">
      <p className="cx-hint muted">Settings for the next text you type. Select a text layer to edit it here.</p>
      <div className="cx-choice"><span>Font</span>
        <Select label="Font" value={opts.font} options={FONTS} onChange={(f) => S().setOpts({ font: f })} />
      </div>
      <NumberBox label="Size" min={6} max={800} suffix="px" width={80} value={opts.fontSize} onChange={(v) => S().setOpts({ fontSize: v })} />
      <button type="button" className="btn btn-quiet btn-sm" onClick={() => S().setTool('text')}><Icon name="text" size={14} />Use the Type tool</button>
    </div>
  );
}
