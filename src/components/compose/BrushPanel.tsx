'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Icon } from '@/components/ui/Icon';
import { RangeField } from '@/components/ui/RangeField';
import { StrokeBuffer } from '@/lib/compose/paint';
import { brushForTool, stampTools, useCompose, useComposePrefs } from '@/lib/compose/store';
import { useComposeUI } from '@/lib/compose/ui';

const presets = [
  { label: 'Soft round', tip: 'round', hardness: 0, flow: 80, spacing: 12 },
  { label: 'Hard round', tip: 'round', hardness: 100, flow: 100, spacing: 12 },
  { label: 'Airbrush', tip: 'round', hardness: 0, flow: 10, spacing: 8 },
  { label: 'Square stamp', tip: 'square', hardness: 100, flow: 100, spacing: 100 },
] as const;

export function BrushPanel({ showActions, docked }: { showActions?: () => void; docked?: boolean }) {
  const opts = useCompose((s) => s.opts);
  const tool = useCompose((s) => s.tool);
  const fg = useCompose((s) => s.fg);
  const customPresets = useComposePrefs((s) => s.brushPresets);
  const [name, setName] = useState<string | null>(null);
  const brush = brushForTool(tool, opts);
  const hasTip = stampTools.includes(tool);
  const sizeLimit = tool === 'spot-heal' ? 160 : hasTip || tool === 'remove' ? 5000 : 1000;
  const fixedHardness = tool === 'pencil' || tool === 'spot-heal' || tool === 'remove';
  const preview = useRef<HTMLCanvasElement>(null);
  const set = useCompose.getState().setOpts;

  useEffect(() => {
    const canvas = preview.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const current = brushForTool(tool, opts);
    const size = Math.max(6, Math.min(54, Math.sqrt(current.size) * 3));
    const stroke = new StrokeBuffer(0, 0, canvas.width, canvas.height, { ...current, size },
      tool === 'eraser' ? '#ffffff' : fg, tool === 'pencil');
    for (let x = 30; x <= canvas.width - 30; x += 3) {
      stroke.to(x, canvas.height / 2 + Math.sin((x - 30) / 34) * 10);
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.globalAlpha = current.opacity / 100;
    ctx.drawImage(stroke.buffer, 0, 0);
  }, [fg, opts, tool]);

  return <section className="cx-brush-panel" data-docked={docked || undefined} role={docked ? undefined : 'dialog'} aria-label="Brush settings">
    {!docked && <header><h2>Brush settings</h2><button className="icon-btn" type="button" aria-label="Close brush settings" onClick={() => useComposeUI.getState().setMenu(null)}><Icon name="x" size={15} /></button></header>}
    <div className="cx-brush-preview" data-dark={fg.toLowerCase() === '#ffffff' || tool === 'eraser' || undefined}>
      <canvas ref={preview} width={264} height={70} aria-label="Live brush stroke preview" />
    </div>
    {hasTip && <div className="cx-brush-presets" aria-label="Brush presets">
      {presets.map(({ label, ...values }) => <button key={label} type="button" className="btn btn-secondary btn-sm"
        disabled={tool === 'pencil' && values.hardness < 100}
        aria-pressed={opts.tip === values.tip && brush.hardness === values.hardness && opts.flow === values.flow && opts.spacing === values.spacing}
        onClick={() => set(values)}>{label}</button>)}
    </div>}
    <RangeField label="Brush size" min={1} max={sizeLimit} value={Math.min(opts.size, sizeLimit)} suffix=" px" onChange={(size) => set({ size })} />
    <RangeField label="Brush hardness" min={0} max={100} value={brush.hardness} suffix="%" disabled={fixedHardness} onChange={(hardness) => set({ hardness })} />
    {hasTip && <>
      <RangeField label="Brush opacity" min={1} max={100} value={opts.opacity} suffix="%" onChange={(opacity) => set({ opacity })} />
      <RangeField label="Brush flow" min={1} max={100} value={opts.flow} suffix="%" onChange={(flow) => set({ flow })} />
      <RangeField label="Stamp spacing" min={1} max={180} value={opts.spacing} suffix="%" onChange={(spacing) => set({ spacing })} />
      <fieldset className="cx-brush-tips"><legend>Brush tip</legend>
        {(['round', 'square'] as const).map((tip) => <button type="button" className="btn btn-secondary btn-sm" key={tip} aria-pressed={opts.tip === tip}
          onClick={() => set({ tip })}>{tip === 'round' ? 'Round' : 'Square'}</button>)}
      </fieldset>
      {customPresets.length > 0 && <div className="cx-custom-brushes" aria-label="Saved brush presets">
        {customPresets.map((preset) => <div key={preset.id}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => set(preset.settings)}>{preset.name}</button>
          <button type="button" className="icon-btn" aria-label={`Delete brush preset ${preset.name}`}
            onClick={() => useComposePrefs.getState().deleteBrushPreset(preset.id)}><Icon name="trash" size={14} /></button>
        </div>)}
      </div>}
      {name === null ? <button type="button" className="btn btn-quiet btn-sm cx-brush-actions" disabled={customPresets.length >= 12}
        onClick={() => setName('')}>Save brush preset…</button> : <form className="cx-brush-save" onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim()) return;
        const settings = { size: brush.size, hardness: brush.hardness, opacity: brush.opacity, flow: brush.flow,
          tip: opts.tip, spacing: opts.spacing };
        useComposePrefs.getState().addBrushPreset({ id: crypto.randomUUID(), name: name.trim(), settings });
        setName(null);
      }}>
        <label className="app-modal-field">Preset name
          <input className="app-text-input" value={name} maxLength={40} required onChange={(event) => setName(event.target.value)} />
        </label>
        <div>
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => setName(null)}>Cancel</button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={!name.trim()}>Save preset</button>
        </div>
      </form>}
    </>}
    {showActions && <button type="button" className="btn btn-quiet btn-sm cx-brush-actions" onClick={showActions}>Canvas actions <ChevronRight size={13} /></button>}
  </section>;
}
