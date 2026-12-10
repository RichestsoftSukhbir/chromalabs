'use client';

import { Check as CheckBox, ColorSwatch, NumberBox, Select } from './Controls';
import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { Icon } from '@/components/ui/Icon';
import type { IconName } from '@/components/ui/icon-data';
import { ProBadge, requirePro } from '@/components/ui/ProGate';
import { applyTransform, fillPath, pathToSelection, pathToShapeLayer, smartSelect, strokePath } from '@/lib/compose/actions';
import { brushForTool, brushSettingsTools, useCompose, type ToolId, type ToolOptions } from '@/lib/compose/store';
import { useComposeUI } from '@/lib/compose/ui';
import { cropTo } from '@/lib/compose/actions';
import { aiRemove, removePainted } from '@/lib/compose/ai-actions';
import { activeLayer, contentBounds, isRaster, renderText, replaceLayer, type Layer } from '@/lib/compose/doc';
import { toast } from '@/components/ui/Toast';
import type { DockEdge } from '@/lib/compose/workspace-layout';

type ToolDef = { id: ToolId; label: string; icon: IconName; key: string; pro?: boolean };
export const GROUPS: ToolDef[][] = [
  [{ id: 'move', label: 'Move', icon: 'move', key: 'V' }],
  [{ id: 'marquee', label: 'Rectangular marquee', icon: 'marquee', key: 'M' }, { id: 'ellipse-marquee', label: 'Elliptical marquee', icon: 'radial', key: 'M' }],
  [{ id: 'lasso', label: 'Lasso', icon: 'lasso', key: 'L' }, { id: 'polygon-lasso', label: 'Polygonal lasso', icon: 'polygon', key: 'L' }],
  [{ id: 'ai-select', label: 'AI object select', icon: 'sparkleFree', key: 'W' }, { id: 'object-select', label: 'Object selection', icon: 'subject', key: 'W' }, { id: 'quick-select', label: 'Quick selection', icon: 'quickSelect', key: 'W' }, { id: 'wand', label: 'Magic wand', icon: 'wand', key: 'W' }],
  [{ id: 'crop', label: 'Crop', icon: 'crop', key: 'C' }],
  [{ id: 'eyedropper', label: 'Eyedropper', icon: 'pipette', key: 'I' }],
  [{ id: 'spot-heal', label: 'Spot healing brush', icon: 'spotHeal', key: 'J' }, { id: 'heal', label: 'Healing brush', icon: 'heal', key: 'J' }, { id: 'remove', label: 'AI remove', icon: 'dust', key: 'J', pro: true }, { id: 'red-eye', label: 'Red eye', icon: 'redeye', key: 'J' }],
  [{ id: 'brush', label: 'Brush', icon: 'brush', key: 'B' }, { id: 'pencil', label: 'Pencil', icon: 'pencil', key: 'B' }],
  [{ id: 'clone', label: 'Clone stamp', icon: 'clone', key: 'S' }],
  [{ id: 'eraser', label: 'Eraser', icon: 'eraser', key: 'E' }, { id: 'magic-eraser', label: 'Magic eraser', icon: 'wand', key: 'E' }],
  [{ id: 'gradient', label: 'Gradient', icon: 'linear', key: 'G' }, { id: 'bucket', label: 'Paint bucket', icon: 'bucket', key: 'G' }],
  [{ id: 'blur', label: 'Blur', icon: 'blur', key: 'R' }, { id: 'sharpen', label: 'Sharpen', icon: 'sharpen', key: 'R' }, { id: 'smudge', label: 'Smudge', icon: 'smudge', key: 'R' }],
  [{ id: 'dodge', label: 'Dodge', icon: 'dodge', key: 'O' }, { id: 'burn', label: 'Burn', icon: 'burn', key: 'O' }, { id: 'sponge', label: 'Sponge', icon: 'sponge', key: 'O' }],
  [{ id: 'pen', label: 'Pen', icon: 'pen', key: 'P' }],
  [{ id: 'text', label: 'Type', icon: 'text', key: 'T' }],
  [{ id: 'rect', label: 'Rectangle', icon: 'rect', key: 'U' }, { id: 'ellipse', label: 'Ellipse', icon: 'ellipse', key: 'U' }, { id: 'polygon', label: 'Polygon', icon: 'polygon', key: 'U' }, { id: 'star', label: 'Star', icon: 'star', key: 'U' }, { id: 'line', label: 'Line', icon: 'line', key: 'U' }],
  [{ id: 'hand', label: 'Hand', icon: 'hand', key: 'H' }],
  [{ id: 'zoom', label: 'Zoom', icon: 'zoomTool', key: 'Z' }],
];
export const ALL_TOOLS = GROUPS.flat();
export const selectionTools: ToolId[] = ['marquee', 'ellipse-marquee', 'lasso', 'polygon-lasso', 'ai-select', 'object-select', 'quick-select', 'wand'];
export const toolLabel = (id: ToolId) => ALL_TOOLS.find((t) => t.id === id)?.label ?? id;

const lastInGroup = new Map<number, ToolId>();
/** Selects a tool by its shortcut; repeated presses (or Shift) cycle the group. */
export function toolByKey(key: string, cycle: boolean) {
  const gi = GROUPS.findIndex((g) => g[0].key === key.toUpperCase());
  if (gi < 0) return false;
  const group = GROUPS[gi], cur = useCompose.getState().tool;
  const at = group.findIndex((t) => t.id === cur);
  const next = at >= 0 && cycle ? group[(at + 1) % group.length] : group.find((t) => t.id === lastInGroup.get(gi)) ?? group[0];
  pick(next);
  return true;
}
export async function pick(t: ToolDef) {
  if (t.pro && !(await requirePro('remove'))) return;
  const gi = GROUPS.findIndex((g) => g.includes(t));
  lastInGroup.set(gi, t.id);
  useCompose.getState().setTool(t.id);
}

function openToolPopup(button: HTMLElement, kind: 'group' | 'tool' | 'brush', id?: string) {
  const rect = button.getBoundingClientRect();
  const edge = button.closest<HTMLElement>('[data-tool-edge]')?.dataset.toolEdge;
  const x = !edge || edge === 'top' || edge === 'bottom' ? rect.left : edge === 'right' ? rect.left - 5 : rect.right + 5;
  const y = !edge || edge === 'top' ? rect.bottom + 5 : edge === 'bottom' ? rect.top - 5 : rect.top;
  useComposeUI.getState().setMenu({ kind, id, x, y, align: edge === 'right' ? 'left' : edge === 'bottom' ? 'above' : undefined, doc: null });
}

export function Toolbox({ edge, grip }: { edge: DockEdge; grip: ReactNode }) {
  const tool = useCompose((s) => s.tool);
  const fg = useCompose((s) => s.fg), bg = useCompose((s) => s.bg);
  const menu = useComposeUI((s) => s.menu);
  const press = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const held = useRef(false);
  useEffect(() => () => clearTimeout(press.current), []);
  return (
    <aside className="cx-tools-dock" aria-label="Tool dock" data-tool-edge={edge}>
      {grip}
      <div className="cx-toolbox" id="cx-toolbox" role="group" aria-label="Editing tools">
      {GROUPS.map((g, gi) => {
        const active = g.find((t) => t.id === tool);
        const shown = active ?? g.find((t) => t.id === lastInGroup.get(gi)) ?? g[0];
        const kind = g.length > 1 ? 'group' : 'tool';
        const context = (e: MouseEvent<HTMLButtonElement>) => {
          e.preventDefault();
          clearTimeout(press.current);
          held.current = true;
          openToolPopup(e.currentTarget, kind, shown.id);
        };
        return (
          <div key={gi} className="cx-tool-slot">
            <button type="button" className="cx-tool" data-group={g.length > 1 || undefined} aria-pressed={!!active} title={g.length > 1 ? `${shown.label} (${shown.key}). Right-click or hold for ${g.length - 1} more` : `${shown.label} (${shown.key})`} aria-label={`${shown.label} (${shown.key})`}
              aria-haspopup="menu" aria-expanded={menu?.id === shown.id && menu.kind === kind}
              onClick={(event) => {
                if (!held.current || event.detail === 0) {
                  if (g.length > 1 && active) openToolPopup(event.currentTarget, 'group', shown.id);
                  else { useComposeUI.getState().setMenu(null); void pick(shown); }
                }
                held.current = false;
              }}
              onContextMenu={context} onKeyDown={(e) => {
                if (e.key === 'ArrowRight' || e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
                  e.preventDefault(); openToolPopup(e.currentTarget, kind, shown.id);
                }
              }}
              onPointerDown={(e) => {
                clearTimeout(press.current);
                held.current = false;
                if (e.button !== 0 || g.length < 2) return;
                const button = e.currentTarget;
                press.current = setTimeout(() => { held.current = true; openToolPopup(button, kind, shown.id); }, 450);
              }}
              onPointerUp={() => clearTimeout(press.current)} onPointerLeave={() => clearTimeout(press.current)} onPointerCancel={() => clearTimeout(press.current)}>
              <Icon name={shown.icon} size={18} />
            </button>
          </div>
        );
      })}
      <div className="cx-swatches">
        <ColorSwatch bare label="Foreground color" className="cx-swatch cx-swatch-fg" style={{ background: fg }} value={fg}
          onChange={(c) => useCompose.getState().setColors(c, useCompose.getState().bg)}><span className="sr-only">Foreground color</span></ColorSwatch>
        <ColorSwatch bare label="Background color" className="cx-swatch cx-swatch-bg" style={{ background: bg }} value={bg}
          onChange={(c) => useCompose.getState().setColors(useCompose.getState().fg, c)}><span className="sr-only">Background color</span></ColorSwatch>
        <button type="button" className="cx-swatch-swap" aria-label="Swap colors (X)" title="Swap colors (X)" onClick={() => useCompose.getState().setColors(bg, fg)}><Icon name="swap" size={12} /></button>
        <button type="button" className="cx-swatch-default" aria-label="Default colors (D)" title="Default colors (D)" onClick={() => useCompose.getState().setColors('#000000', '#ffffff')}><Icon name="defaultColors" size={12} /></button>
      </div>
      </div>
    </aside>
  );
}

function Num({ label, k, min, max, suffix = '', step = 1 }: { label: string; k: keyof ToolOptions; min: number; max: number; suffix?: string; step?: number }) {
  const value = useCompose((s) => s.opts[k]) as number;
  return <NumberBox label={label} value={value} min={min} max={max} step={step} suffix={suffix || undefined} width={suffix ? 68 : 56}
    onChange={(v) => useCompose.getState().setOpts({ [k]: Math.max(min, Math.min(max, v)) } as Partial<ToolOptions>)} />;
}
function Check({ label, k }: { label: string; k: keyof ToolOptions }) {
  const value = useCompose((s) => s.opts[k]) as boolean;
  return <CheckBox label={label} checked={value} onChange={(c) => useCompose.getState().setOpts({ [k]: c } as Partial<ToolOptions>)} />;
}
function Choice<T extends string>({ label, k, options }: { label: string; k: keyof ToolOptions; options: [T, string][] }) {
  const value = useCompose((s) => s.opts[k]) as T;
  return (
    <div className="cx-choice"><span>{label}</span>
      <Select label={label} value={value} options={options.map(([v, l]) => ({ value: v, label: l }))} onChange={(v) => useCompose.getState().setOpts({ [k]: v } as Partial<ToolOptions>)} />
    </div>
  );
}
function ModeButtons() {
  const mode = useCompose((s) => s.opts.selectMode);
  const modes: [ToolOptions['selectMode'], string][] = [['new', 'New selection'], ['add', 'Add to selection (Shift)'], ['subtract', 'Subtract from selection (Alt)'], ['intersect', 'Intersect with selection']];
  return (
    <div className="cx-modes" role="radiogroup" aria-label="Selection mode">
      {modes.map(([m, l]) => (
        <button key={m} type="button" role="radio" aria-checked={mode === m} title={l} aria-label={l} className={`cx-mode cx-mode-${m}`} onClick={() => useCompose.getState().setOpts({ selectMode: m })}>
          <span aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
function SmartButtons() {
  const run = async (k: 'subject' | 'sky') => { await smartSelect(k, useCompose.getState().opts.selectMode); };
  return <>
    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void run('subject')}><Icon name="subject" size={14} />AI Select subject</button>
    <button type="button" className="btn btn-secondary btn-sm hide-sm" onClick={() => void run('sky')}><Icon name="sky" size={14} />Select sky</button>
  </>;
}

const BRUSH = () => <><Num label="Size" k="size" min={1} max={5000} suffix="px" /><Num label="Hardness" k="hardness" min={0} max={100} suffix="%" /><Num label="Opacity" k="opacity" min={1} max={100} suffix="%" /><Num label="Flow" k="flow" min={1} max={100} suffix="%" /></>;

const FONT_OPTIONS = ['Inter Tight', 'Georgia', 'Times New Roman', 'Arial', 'Helvetica', 'Courier New', 'Impact', 'Trebuchet MS'];
const WEIGHTS = [{ value: '300', label: 'Light' }, { value: '400', label: 'Regular' }, { value: '500', label: 'Medium' }, { value: '600', label: 'Semibold' }, { value: '700', label: 'Bold' }, { value: '900', label: 'Black' }];

/**
 * Type options act on the selected text layer live, as in Photoshop; with no text layer
 * selected they set up the next text you type.
 */
function TypeOptions() {
  const doc = useCompose((s) => s.doc);
  const l = doc ? activeLayer(doc) : null;
  const start = useRef<typeof doc>(null);
  if (!l || l.kind !== 'text') return <>
    <Choice label="Font" k="font" options={FONT_OPTIONS.map((f) => [f, f] as [string, string])} />
    <Num label="Size" k="fontSize" min={6} max={800} suffix="px" />
    <span className="muted hide-sm">Click to type on the canvas, or click text to edit it. Esc or Ctrl Enter finishes</span>
  </>;
  const t = l.text;
  // live change; one history step when the gesture ends
  const live = (patch: Partial<typeof t>) => {
    const d = useCompose.getState().doc;
    if (!d) return;
    const cur = d.layers.find((x) => x.id === l.id);
    if (cur?.kind !== 'text') return;
    if (!start.current) start.current = d;
    const text = { ...cur.text, ...patch };
    useCompose.getState().patch(replaceLayer(d, l.id, { text, canvas: renderText(text) } as Partial<Layer>));
  };
  const end = () => {
    const s0 = start.current, now = useCompose.getState().doc;
    start.current = null;
    if (s0 && now && s0 !== now) { useCompose.setState({ doc: s0 }); useCompose.getState().commit(now, 'Edit type'); }
  };
  const apply = (patch: Partial<typeof t>) => { live(patch); end(); };
  return <>
    <div className="cx-choice"><span>Font</span><Select label="Font" value={t.font} options={FONT_OPTIONS} onChange={(f) => { apply({ font: f }); useCompose.getState().setOpts({ font: f }); }} /></div>
    <Select label="Weight" value={String(t.weight)} options={WEIGHTS} onChange={(w) => apply({ weight: Number(w) })} />
    <NumberBox label="Size" min={6} max={800} suffix="px" width={68} value={t.size} onChange={(v) => live({ size: v })} onCommit={end} />
    <button type="button" className="icon-btn" aria-pressed={t.italic} aria-label="Italic" title="Italic" onClick={() => apply({ italic: !t.italic })}><Icon name="italic" size={14} /></button>
    <div className="cx-seg" role="radiogroup" aria-label="Alignment">
      {(['left', 'center', 'right'] as const).map((a) => <button key={a} type="button" role="radio" aria-checked={t.align === a} aria-label={`Align ${a}`} title={`Align ${a}`}
        onClick={() => apply({ align: a })}><Icon name={a === 'left' ? 'alignLeft' : a === 'center' ? 'alignCenter' : 'alignRight'} size={14} /></button>)}
    </div>
    <ColorSwatch label="Text color" value={t.color} onChange={(c) => live({ color: c })} onCommit={end} />
    <span className="muted hide-sm">Editing {l.name}. Changes apply live</span>
  </>;
}

export function OptionsBar() {
  const tool = useCompose((s) => s.tool);
  const opts = useCompose((s) => s.opts);
  const brushOpen = useComposeUI((s) => s.menu?.kind === 'brush');
  const maskEdit = useCompose((s) => s.maskEdit);
  const xf = useComposeUI((s) => s.xf);
  const crop = useComposeUI((s) => s.crop);
  if (xf) return (
    <div className="cx-options" role="toolbar" aria-label="Free transform options">
      <span className="cx-options-title"><Icon name="transform" size={16} />Free transform</span>
      <span className="muted hide-sm">Drag corners to scale (Shift frees the ratio), drag outside to rotate</span>
      <span className="cx-grow" />
      <button type="button" className="btn btn-quiet btn-sm" onClick={cancelTransform}>Cancel</button>
      <button type="button" className="btn btn-primary btn-sm" onClick={commitTransform}><Icon name="check" size={14} />Apply</button>
    </div>
  );
  const def = ALL_TOOLS.find((t) => t.id === tool);
  return (
    <div className="cx-options" role="toolbar" aria-label={`${def?.label ?? 'Tool'} options`}>
      <span className="cx-options-title">{def && <Icon name={def.icon} size={16} />}{def?.label}</span>
      {brushSettingsTools.includes(tool) && <button type="button" className="btn btn-secondary btn-sm cx-brush-trigger"
        aria-label="Brush settings" aria-haspopup="dialog" aria-expanded={brushOpen}
        onClick={(e) => brushOpen ? useComposeUI.getState().setMenu(null) : openToolPopup(e.currentTarget, 'brush')}>
        <span className="cx-tip-icon" data-square={brushForTool(tool, opts).tip === 'square' || undefined}
          style={{ background: `radial-gradient(circle, var(--text) ${brushForTool(tool, opts).hardness / 2}%, transparent 72%)` }} />
        Brush settings <ChevronDown size={12} aria-hidden="true" />
      </button>}
      {tool === 'move' && <><Check label="Auto-select" k="autoSelect" /><button type="button" className="btn btn-secondary btn-sm" onClick={() => startTransform()}><Icon name="transform" size={14} />Transform<kbd className="hide-sm">Ctrl T</kbd></button></>}
      {(tool === 'marquee' || tool === 'ellipse-marquee' || tool === 'lasso' || tool === 'polygon-lasso') && <><ModeButtons /><Num label="Feather" k="feather" min={0} max={250} suffix="px" /><SmartButtons /></>}
      {tool === 'ai-select' && <><ModeButtons /><span className="cx-ai-badge">AI</span><span className="muted hide-sm">Hover to find an object, click to select it. Shift adds, Alt subtracts</span><SmartButtons /></>}
      {tool === 'object-select' && <ObjectOptions />}
      {tool === 'magic-eraser' && <><Num label="Tolerance" k="tolerance" min={0} max={255} /><Check label="Contiguous" k="contiguous" /></>}
      {tool === 'red-eye' && <><Num label="Pupil size" k="size" min={4} max={400} suffix="px" /><span className="muted hide-sm">Click each red pupil</span></>}
      {tool === 'pen' && <PenOptions />}
      {(tool === 'polygon' || tool === 'star') && <Num label={tool === 'star' ? 'Points' : 'Sides'} k="sides" min={3} max={64} />}
      {tool === 'quick-select' && <><Num label="Size" k="size" min={1} max={1000} suffix="px" /><Check label="Sample all layers" k="sampleAll" /><SmartButtons /></>}
      {tool === 'wand' && <><ModeButtons /><Num label="Tolerance" k="tolerance" min={0} max={255} /><Check label="Contiguous" k="contiguous" /><Check label="Sample all layers" k="sampleAll" /><SmartButtons /></>}
      {tool === 'crop' && <>
        <Choice label="Ratio" k="cropAspect" options={[['free', 'Free'], ['original', 'Original'], ['1:1', '1 : 1'], ['4:5', '4 : 5'], ['3:2', '3 : 2'], ['4:3', '4 : 3'], ['16:9', '16 : 9'], ['9:16', '9 : 16']]} />
        {crop && <span className="mono muted">{Math.round(crop.w)} × {Math.round(crop.h)}</span>}
        <span className="cx-grow" />
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => { const d = useCompose.getState().doc; if (d) useComposeUI.getState().setCrop({ x: 0, y: 0, w: d.width, h: d.height }); }}>Reset</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => { const c = useComposeUI.getState().crop; if (c) { cropTo(c); const d = useCompose.getState().doc!; useComposeUI.getState().setCrop({ x: 0, y: 0, w: d.width, h: d.height }); } }}><Icon name="check" size={14} />Apply crop</button>
      </>}
      {tool === 'eyedropper' && <Choice label="Sample" k="sampleSize" options={[['1', 'Point'], ['3', '3 by 3 average'], ['5', '5 by 5 average']]} />}
      {(tool === 'brush' || tool === 'pencil' || tool === 'eraser') && <><BRUSH />{maskEdit && <span className="cx-tag">Painting the mask</span>}</>}
      {(tool === 'clone' || tool === 'heal') && <><Num label="Size" k="size" min={1} max={5000} suffix="px" /><Num label="Hardness" k="hardness" min={0} max={100} suffix="%" /><Num label="Opacity" k="opacity" min={1} max={100} suffix="%" /><Check label="Aligned" k="cloneAligned" /><Check label="Sample all layers" k="sampleAll" /><span className="muted hide-sm">Alt-click to set the source</span></>}
      {tool === 'spot-heal' && <><Num label="Size" k="size" min={1} max={160} suffix="px" /><Check label="Sample all layers" k="sampleAll" /><span className="muted hide-sm">Paint over small spots</span></>}
      {tool === 'remove' && <RemoveOptions />}
      {tool === 'gradient' && <><Choice label="Type" k="gradientType" options={[['linear', 'Linear'], ['radial', 'Radial']]} /><Check label="Fade to transparent" k="gradientToTransparent" /><Num label="Opacity" k="opacity" min={1} max={100} suffix="%" /></>}
      {tool === 'bucket' && <><Num label="Tolerance" k="tolerance" min={0} max={255} /><Check label="Contiguous" k="contiguous" /><Check label="Sample all layers" k="sampleAll" /><Num label="Opacity" k="opacity" min={1} max={100} suffix="%" /></>}
      {(tool === 'blur' || tool === 'sharpen' || tool === 'smudge') && <><Num label="Size" k="size" min={1} max={1000} suffix="px" /><Num label="Strength" k="flow" min={1} max={100} suffix="%" /></>}
      {(tool === 'dodge' || tool === 'burn') && <><Num label="Size" k="size" min={1} max={1000} suffix="px" /><Choice label="Range" k="range" options={[['shadows', 'Shadows'], ['midtones', 'Midtones'], ['highlights', 'Highlights']]} /><Num label="Exposure" k="flow" min={1} max={100} suffix="%" /></>}
      {tool === 'sponge' && <><Num label="Size" k="size" min={1} max={1000} suffix="px" /><SpongeMode /><Num label="Flow" k="flow" min={1} max={100} suffix="%" /></>}
      {tool === 'text' && <TypeOptions />}
      {(tool === 'rect' || tool === 'ellipse' || tool === 'line' || tool === 'polygon' || tool === 'star') && <>{tool !== 'line' && <Check label="Fill" k="shapeFill" />}{tool !== 'line' && <Check label="Stroke" k="shapeStroke" />}<Num label={tool === 'line' ? 'Weight' : 'Stroke'} k="strokeWidth" min={1} max={200} suffix="px" />{tool === 'rect' && <Num label="Radius" k="radius" min={0} max={1000} suffix="px" />}</>}
      {(tool === 'hand' || tool === 'zoom') && <><button type="button" className="btn btn-secondary btn-sm" onClick={() => useComposeUI.getState().view('fit')}>Fit screen</button><button type="button" className="btn btn-secondary btn-sm" onClick={() => useComposeUI.getState().view('actual')}>100%</button></>}
    </div>
  );
}

function PenOptions() {
  const path = useComposeUI((s) => s.path);
  const has = !!path && path.pts.length > 1;
  return <>
    <span className="muted hide-sm">{path ? `${path.pts.length} points${path.closed ? ', closed' : ''}` : 'Click to add points, drag for curves, click the first point to close'}</span>
    <button type="button" className="btn btn-secondary btn-sm" disabled={!has} onClick={() => path && pathToSelection(path)}>Selection</button>
    <button type="button" className="btn btn-secondary btn-sm" disabled={!has} onClick={() => path && pathToShapeLayer(path)}>Shape</button>
    <button type="button" className="btn btn-quiet btn-sm" disabled={!has} onClick={() => path && fillPath(path)}>Fill</button>
    <button type="button" className="btn btn-quiet btn-sm" disabled={!has} onClick={() => path && strokePath(path)}>Stroke</button>
    <button type="button" className="btn btn-quiet btn-sm" disabled={!path} onClick={() => useComposeUI.getState().setPath(null)}>Delete path</button>
  </>;
}

function SpongeMode() {
  const sat = useCompose((s) => s.opts.saturate);
  return (
    <div className="cx-choice"><span>Mode</span>
      <Select label="Sponge mode" value={sat ? 'saturate' : 'desaturate'} onChange={(v) => useCompose.getState().setOpts({ saturate: v === 'saturate' })}
        options={[{ value: 'desaturate', label: 'Desaturate' }, { value: 'saturate', label: 'Saturate' }]} />
    </div>
  );
}

// free transform lifecycle

export function startTransform() {
  const d = useCompose.getState().doc;
  if (!d) return;
  const l = activeLayer(d);
  if (!l || !isRaster(l)) { toast('Choose a pixel, text or shape layer to transform.'); return; }
  if (l.locked) { toast(`${l.name} is locked.`); return; }
  const b = contentBounds(l);
  if (!b) { toast('This layer is empty.'); return; }
  useComposeUI.getState().setXf({ layerId: l.id, box: b, m: new DOMMatrix() });
  useCompose.getState().setOv({ transform: { layerId: l.id, m: new DOMMatrix() } });
}
export function commitTransform() {
  const x = useComposeUI.getState().xf;
  if (!x) return;
  useComposeUI.getState().setXf(null);
  useCompose.getState().setOv({});
  if (!x.m.isIdentity) applyTransform(x.layerId, x.m);
}
export function cancelTransform() {
  useComposeUI.getState().setXf(null);
  useCompose.getState().setOv({});
}

/** AI remove: paint over any number of targets, then remove them together. */
function RemoveOptions() {
  const painted = useComposeUI((s) => !!s.removeMask);
  const each = useCompose((s) => !!s.opts.removeEach);
  const hasSel = useCompose((s) => !!s.doc?.selection);
  return <>
    <Num label="Size" k="size" min={1} max={5000} suffix="px" />
    <Check label="Sample all layers" k="sampleAll" />
    <Check label="Remove after each stroke" k="removeEach" />
    {!each && <>
      <button type="button" className="btn btn-primary btn-sm" disabled={!painted} onClick={async () => { if (await requirePro('remove')) await removePainted(); }}>Remove</button>
      <button type="button" className="btn btn-quiet btn-sm" disabled={!painted} onClick={() => useComposeUI.getState().setRemoveMask(null)}>Clear</button>
    </>}
    {hasSel && <button type="button" className="btn btn-secondary btn-sm" onClick={async () => { if (await requirePro('remove')) await aiRemove(); }}>Remove selection</button>}
    <span className="muted hide-sm">{each ? 'Paint over what you want gone' : 'Paint over everything you want gone, then Remove (Enter). Alt paints out.'}</span>
    <ProBadge />
  </>;
}

function ObjectOptions() {
  const mode = useCompose((s) => s.opts.objectMode ?? 'lasso');
  return <>
    <ModeButtons />
    <span className="muted">Mode</span>
    <Select label="Object selection mode" value={mode} options={[{ value: 'lasso', label: 'Lasso' }, { value: 'rect', label: 'Rectangle' }] as const}
      onChange={(v) => useCompose.getState().setOpts({ objectMode: v })} />
    <Check label="Sample all layers" k="sampleAll" />
    <span className="muted hide-sm">{mode === 'lasso' ? 'Circle the object loosely and the AI selects it' : 'Drag a box around the object'}</span>
    <SmartButtons />
  </>;
}
