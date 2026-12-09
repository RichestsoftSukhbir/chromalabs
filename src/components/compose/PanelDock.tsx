'use client';

import { useContext, useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react';
import { Icon } from '@/components/ui/Icon';
import { useComposePrefs } from '@/lib/compose/store';
import { panelNames, type DockEdge, type PanelGroup, type PanelStack } from '@/lib/compose/workspace-layout';
import { BrushPanel } from './BrushPanel';
import { DropContext, ResizeGrip, openDockMenu, useDockDrag } from './DockHandles';
import { ColorPanel, HistogramPanel, InfoPanel, NavigatorPanel, SwatchesPanel } from './InfoPanels';
import { CharacterPanel, ChannelsPanel, GroupsPanel, PathsPanel, panelIcons } from './MorePanels';
import { AdjustmentsPanel, HistoryPanel, LayersPanel, PropertiesPanel } from './Panels';

const prefs = () => useComposePrefs.getState();

function PanelBody({ id }: { id: PanelGroup }) {
  switch (id) {
    case 'navigator': return <NavigatorPanel />;
    case 'histogram': return <HistogramPanel />;
    case 'info': return <InfoPanel />;
    case 'color': return <ColorPanel />;
    case 'swatches': return <SwatchesPanel />;
    case 'brush': return <BrushPanel docked />;
    case 'character': return <CharacterPanel />;
    case 'properties': return <PropertiesPanel />;
    case 'adjustments': return <AdjustmentsPanel />;
    case 'layers': return <LayersPanel />;
    case 'channels': return <ChannelsPanel />;
    case 'paths': return <PathsPanel />;
    case 'history': return <HistoryPanel />;
    case 'groups': return <GroupsPanel />;
  }
}

/** Panels that manage their own padding and fill the whole body. */
const FLUSH: PanelGroup[] = ['layers', 'navigator', 'groups', 'paths', 'channels', 'history'];

function Tab({ stack, id }: { stack: PanelStack; id: PanelGroup }) {
  const props = useDockDrag({ panel: id }, () => prefs().updateStack(stack.id, { active: id, folded: false }));
  const drop = useContext(DropContext);
  return <button type="button" role="tab" aria-selected={stack.active === id} data-drop={drop?.into === stack.id && stack.tabs.at(-1) === id || undefined}
    title={`${panelNames[id]}. Drag to move or to group with another panel. Double-click to minimize.`} {...props}
    onDoubleClick={() => prefs().updateStack(stack.id, { folded: !stack.folded })}
    onContextMenu={(e) => { e.preventDefault(); openDockMenu(e.currentTarget, `panel:${id}`, { x: e.clientX, y: e.clientY }); }}>
    {panelNames[id]}
  </button>;
}

function StackHead({ stack, edge, flyout }: { stack: PanelStack; edge: DockEdge; flyout?: () => void }) {
  const grip = useDockDrag({ stack: stack.id }, () => undefined);
  const drop = useContext(DropContext);
  return <div className="cx-panel-head" data-stack-head={stack.id} data-drop={drop?.into === stack.id || undefined}
    onDoubleClick={(e) => { if (!flyout && (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('cx-grow'))) prefs().updateStack(stack.id, { folded: !stack.folded }); }}>
    <button type="button" className="cx-dock-grip" title="Drag to move this panel group" aria-label={`Move ${stack.tabs.map((t) => panelNames[t]).join(' and ')}`} {...grip}
      onContextMenu={(e) => { e.preventDefault(); openDockMenu(e.currentTarget, `stack:${stack.id}`, { x: e.clientX, y: e.clientY }); }}>
      <Icon name="dots" size={12} />
    </button>
    <div className="cx-tabs" role="tablist" aria-label={stack.tabs.map((t) => panelNames[t]).join(' and ')}>
      {stack.tabs.map((t) => <Tab key={t} stack={stack} id={t} />)}
    </div>
    <span className="cx-grow" />
    {flyout ? <>
      <button type="button" className="cx-panel-fold" title="Dock as a full panel" aria-label="Dock as a full panel" onClick={() => { prefs().updateStack(stack.id, { iconic: false, folded: false }); flyout(); }}>
        <Icon name="panel" size={13} /></button>
      <button type="button" className="cx-panel-fold" title="Close" aria-label="Close flyout" onClick={flyout}><Icon name="x" size={13} /></button>
    </> : <>
      <button type="button" className="cx-panel-fold" title="Collapse to icons" aria-label="Collapse to icons" onClick={() => prefs().updateStack(stack.id, { iconic: true })}>
        <Icon name={edge === 'left' ? 'caretLeft' : edge === 'right' ? 'caretRight' : 'minus'} size={12} /></button>
      <button type="button" className="cx-panel-fold" title="Panel options: minimize, move, close" aria-label="Panel options" aria-haspopup="menu"
        onClick={(e) => openDockMenu(e.currentTarget, `stack:${stack.id}`)}><Icon name="menu" size={13} /></button>
    </>}
  </div>;
}

/** One tab group in a dock column. */
function StackView({ stack, edge, horizontal, fill, resize }: { stack: PanelStack; edge: DockEdge; horizontal: boolean; fill: boolean; resize: boolean }) {
  const drop = useContext(DropContext);
  const open = !stack.folded;
  return <section className={`cx-panel cx-panel-${stack.active} ${open ? 'is-open' : 'is-closed'} ${fill ? 'is-fill' : ''}`}
    data-stack={stack.id} data-drop-before={drop?.before === stack.id || undefined} data-drop-after={drop?.after && drop.before === stack.id || undefined}
    data-sized={!!stack.size || undefined} style={stack.size ? { '--cx-size': `${stack.size}px` } as CSSProperties : undefined}>
    <StackHead stack={stack} edge={edge} />
    {open && <div className={`cx-panel-body ${FLUSH.includes(stack.active) ? 'cx-panel-body-flush' : ''}`} role="tabpanel" aria-label={panelNames[stack.active]}>
      <PanelBody id={stack.active} />
    </div>}
    {resize && open && <ResizeGrip label={`Resize ${panelNames[stack.active]}`} className="cx-panel-resize"
      axis={horizontal ? 'x' : 'y'} direction={1} min={horizontal ? 180 : 64} max={horizontal ? 900 : 1400}
      value={stack.size ?? (horizontal ? 280 : 220)} onResize={(size) => prefs().updateStack(stack.id, { size })} />}
  </section>;
}

export function PanelColumn({ stacks, edge, horizontal, resize = true }: { stacks: PanelStack[]; edge: DockEdge; horizontal: boolean; resize?: boolean }) {
  const lastOpen = stacks.findLastIndex((s) => !s.folded);
  return <div className="cx-panels" aria-label="Panels" data-column={edge}>
    {stacks.map((s, i) => <StackView key={s.id} stack={s} edge={edge} horizontal={horizontal} fill={i === lastOpen} resize={resize && i !== lastOpen} />)}
  </div>;
}

function RailIcon({ stack, id, active, onOpen }: { stack: PanelStack; id: PanelGroup; active: boolean; onOpen: (id: PanelGroup, stack: string) => void }) {
  const props = useDockDrag({ panel: id }, () => onOpen(id, stack.id));
  return <button type="button" className="cx-rail-btn" aria-pressed={active} aria-label={panelNames[id]} title={`${panelNames[id]}. Click to open, drag to move.`} {...props}
    onContextMenu={(e) => { e.preventDefault(); openDockMenu(e.currentTarget, `stack:${stack.id}`, { x: e.clientX, y: e.clientY }); }}>
    <Icon name={panelIcons[id]} size={17} />
  </button>;
}

/** Photoshop's collapsed icon bar: one icon per panel, each opening a flyout. */
export function IconRail({ stacks, edge, open, onOpen }: {
  stacks: PanelStack[]; edge: DockEdge; open: string | null;
  onOpen: (panel: PanelGroup, stack: string) => void;
}) {
  const drop = useContext(DropContext);
  return <nav className="cx-rail" aria-label={`${edge} icon panels`} data-rail={edge} data-drop={drop?.rail && drop.edge === edge && !drop.into && !drop.before || undefined}>
    {stacks.map((s) => <div key={s.id} className="cx-rail-stack" data-stack={s.id} data-rail-stack
      data-drop={drop?.into === s.id || drop?.before === s.id || undefined}>
      {s.tabs.map((t) => <RailIcon key={t} stack={s} id={t} active={open === s.id && s.active === t} onOpen={onOpen} />)}
    </div>)}
  </nav>;
}

/** Panel opened from the icon bar, floating next to it. */
export function Flyout({ stack, edge, close }: { stack: PanelStack; edge: DockEdge; close: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const panel = stack.active;
  const shown: PanelStack = { ...stack, folded: false };
  useLayoutEffect(() => {
    const node = ref.current, icon = document.querySelector<HTMLElement>(`[data-rail-stack][data-stack="${stack.id}"]`);
    if (!node || !icon) return;
    const r = icon.getBoundingClientRect(), box = node.getBoundingClientRect();
    const host = node.offsetParent?.getBoundingClientRect() ?? { left: 0, top: 0 };
    let x = edge === 'right' ? r.left - box.width - 6 : edge === 'left' ? r.right + 6 : r.left;
    let y = edge === 'bottom' ? r.top - box.height - 6 : edge === 'top' ? r.bottom + 6 : r.top;
    x = Math.max(8, Math.min(x, window.innerWidth - box.width - 8));
    y = Math.max(8, Math.min(y, window.innerHeight - box.height - 8));
    node.style.left = `${x - host.left}px`; node.style.top = `${y - host.top}px`;
  }, [stack.id, edge, panel]);
  useEffect(() => {
    const away = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (ref.current?.contains(t as Node) || t?.closest?.('[data-rail], .cx-context, [data-app-modal]')) return;
      close();
    };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', esc); };
  }, [close]);
  return <div ref={ref} className="cx-flyout cx-panel is-open" role="dialog" aria-label={panelNames[panel]}>
    <StackHead stack={shown} edge={edge} flyout={close} />
    <div className={`cx-panel-body ${FLUSH.includes(panel) ? 'cx-panel-body-flush' : ''}`}><PanelBody id={panel} /></div>
  </div>;
}

