'use client';

import { useCallback, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useCompactWorkspace } from '@/lib/use-client';
import { Icon } from '@/components/ui/Icon';
import { useComposePrefs } from '@/lib/compose/store';
import { useComposeUI } from '@/lib/compose/ui';
import { dockEdges, findPanel, findStack, horizontalDock, type DockEdge, type PanelGroup, type PanelStack } from '@/lib/compose/workspace-layout';
import { DockContext, DockGrip, DropContext, ResizeGrip, openDockMenu, type DockEvents, type DockItem, type DropTarget } from './DockHandles';
import { Flyout, IconRail, PanelColumn } from './PanelDock';
import { Toolbox } from './Tools';

type Gesture = { item: DockItem; x: number; y: number; moving: boolean; tap?: () => void };
type Drop = { edge?: DockEdge; before?: string; into?: string; rail?: boolean };

/** On phones every group stacks in one drawer, most used first. */
const MOBILE_FIRST: PanelGroup[] = ['layers', 'properties', 'adjustments', 'history', 'navigator', 'color', 'brush'];
function mobileOrder(stacks: PanelStack[]) {
  const rank = (s: PanelStack) => Math.min(...s.tabs.map((t) => (MOBILE_FIRST.includes(t) ? MOBILE_FIRST.indexOf(t) : 50)));
  return [...stacks].sort((a, b) => rank(a) - rank(b)).map((s) => ({ ...s, iconic: false, size: undefined }));
}

const edgeOf = (el: Element | null) => (el?.closest<HTMLElement>('[data-dock-edge]')?.dataset.dockEdge as DockEdge | undefined);

export function Workspace({ children }: { children: ReactNode }) {
  const compact = useCompactWorkspace();
  const layout = useComposePrefs((s) => s.workspace);
  const panelsOpen = useComposeUI((s) => s.panels);
  const hidePanels = useComposeUI((s) => s.hidePanels);
  const root = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [moving, setMoving] = useState<DockItem | null>(null);
  const [target, setTarget] = useState<Drop | null>(null);
  const [flyout, setFlyout] = useState<string | null>(null);
  const closeFlyout = useCallback(() => setFlyout(null), []);

  function destination(x: number, y: number, item: DockItem): Drop | null {
    const workspace = root.current;
    if (!workspace) return null;
    const hit = document.elementFromPoint(x, y);
    if (!hit || !workspace.contains(hit)) return null;
    const panel = typeof item === 'object' && 'panel' in item;
    const railStack = hit.closest<HTMLElement>('[data-rail-stack]');
    if (railStack && item !== 'tools') {
      const id = railStack.dataset.stack!;
      return panel ? { into: id, rail: true } : { edge: edgeOf(railStack), before: id, rail: true };
    }
    const rail = hit.closest<HTMLElement>('[data-rail]');
    if (rail && item !== 'tools') return { edge: rail.dataset.rail as DockEdge, rail: true };
    const head = hit.closest<HTMLElement>('[data-stack-head]');
    if (head && panel) return { into: head.dataset.stackHead };
    const stack = hit.closest<HTMLElement>('section[data-stack]');
    if (stack && item !== 'tools') {
      const edge = edgeOf(stack)!;
      const box = stack.getBoundingClientRect();
      const first = horizontalDock(edge) ? x < box.left + box.width / 2 : y < box.top + box.height / 2;
      if (first) return { edge, before: stack.dataset.stack };
      const next = stack.nextElementSibling as HTMLElement | null;
      return { edge, before: next?.dataset.stack };
    }
    const dock = edgeOf(hit);
    if (dock) return { edge: dock };
    const { left, right, top, bottom } = workspace.getBoundingClientRect();
    const edges = [x - left, right - x, y - top, bottom - y];
    const closest = Math.min(...edges);
    return closest <= 64 ? { edge: dockEdges[edges.indexOf(closest)] } : null;
  }

  function clearDrag() {
    gesture.current = null;
    setMoving(null);
    setTarget(null);
  }

  function apply(item: DockItem, drop: Drop) {
    const prefs = useComposePrefs.getState();
    if (item === 'tools') { if (drop.edge) prefs.moveTools(drop.edge); return; }
    if ('panel' in item) {
      if (drop.into) { prefs.movePanel(item.panel, { into: drop.into }); return; }
      if (!drop.edge) return;
      prefs.movePanel(item.panel, { edge: drop.edge, before: drop.before });
      const placed = findPanel(useComposePrefs.getState().workspace, item.panel);
      if (placed) prefs.updateStack(placed.stack.id, { iconic: !!drop.rail, folded: false });
      return;
    }
    if (!drop.edge) return;
    prefs.moveStack(item.stack, drop.edge, drop.before);
    prefs.updateStack(item.stack, { iconic: !!drop.rail });
  }

  const drag: DockEvents = {
    start(event, item, tap) {
      if (event.button !== 0) return;
      gesture.current = { item, x: event.clientX, y: event.clientY, moving: false, tap };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    move(event) {
      const active = gesture.current;
      if (!active) return;
      if (!active.moving && Math.hypot(event.clientX - active.x, event.clientY - active.y) < 6) return;
      if (!active.moving) {
        setMoving(active.item);
        setFlyout(null);
        useComposeUI.getState().setMenu(null);
      }
      active.moving = true;
      const next = destination(event.clientX, event.clientY, active.item);
      setTarget((prev) => prev?.edge === next?.edge && prev?.before === next?.before && prev?.into === next?.into && prev?.rail === next?.rail ? prev : next);
    },
    end(event) {
      const active = gesture.current;
      if (!active) return;
      if (!active.moving) { clearDrag(); active.tap?.(); return; }
      const drop = destination(event.clientX, event.clientY, active.item);
      clearDrag();
      if (drop) apply(active.item, drop);
    },
    cancel() { clearDrag(); },
  };

  function openRail(panel: PanelGroup, stack: string) {
    const found = findStack(useComposePrefs.getState().workspace, stack);
    if (flyout === stack && found?.stack.active === panel) { setFlyout(null); return; }
    useComposePrefs.getState().updateStack(stack, { active: panel });
    setFlyout(stack);
  }

  const flown = flyout ? findStack(layout, flyout) : null;
  const dropMarker: DropTarget = target ? { edge: target.edge, before: target.before, into: target.into, rail: target.rail } : null;

  return <DockContext.Provider value={drag}>
    <DropContext.Provider value={dropMarker}>
      <div className="cx-work" ref={root} data-dragging-dock={!!moving || undefined}>
        {dockEdges.map((edge) => {
          const stacks = hidePanels || compact ? [] : layout.docks[edge];
          const rail = stacks.filter((s) => s.iconic), full = stacks.filter((s) => !s.iconic);
          const tools = layout.tools === edge;
          if (!tools && !stacks.length) return null;
          const horizontal = horizontalDock(edge);
          const size = layout.dockSizes[edge] ?? (horizontal ? 212 : 280);
          return <div key={edge} className="cx-dock-edge" data-position={edge} data-dock-edge={edge}>
            {tools && <Toolbox edge={edge} grip={<DockGrip item="tools" label="Tools" menu={() => {
              const grip = root.current?.querySelector<HTMLElement>('.cx-tools-dock .cx-dock-grip');
              if (grip) openDockMenu(grip, 'tools');
            }} />} />}
            {!!full.length && <div className="cx-side" style={{ '--cx-size': `${size}px` } as CSSProperties}>
              <PanelColumn stacks={full} edge={edge} horizontal={horizontal} />
              <ResizeGrip label={`Resize ${edge} panel dock`} className={`cx-edge-resize is-${edge}`} axis={horizontal ? 'y' : 'x'}
                direction={edge === 'left' || edge === 'top' ? 1 : -1} min={horizontal ? 112 : 200} max={horizontal ? 520 : 640} value={size}
                onResize={(next) => useComposePrefs.getState().resizeDock(edge, next)} />
            </div>}
            {!!rail.length && <IconRail stacks={rail} edge={edge} open={flyout} onOpen={openRail} />}
          </div>;
        })}
        {children}
        {!compact && (hidePanels || !dockEdges.some((e) => layout.docks[e].length)) && <button type="button" className="cx-show-panels"
          title="Bring the panels back (F4 hides and shows them)"
          onClick={() => { if (hidePanels) useComposeUI.getState().toggleHidePanels(); else useComposePrefs.getState().resetWorkspace(); }}>
          <Icon name="panel" size={14} />{hidePanels ? 'Show panels' : 'Restore panels'}</button>}
        {flown && flown.stack.iconic && !hidePanels && !compact && <Flyout stack={flown.stack} edge={flown.edge} close={closeFlyout} />}
        {compact && !hidePanels && <div className={`cx-mobile-panels${panelsOpen ? ' is-open' : ''}`} inert={!panelsOpen}>
          <button type="button" className="btn btn-quiet btn-sm cx-close-panels" onClick={() => useComposeUI.getState().setPanels(false)}>Close panels</button>
          <PanelColumn stacks={mobileOrder(dockEdges.flatMap((edge) => layout.docks[edge]))} edge="right" horizontal={false} resize={false} />
        </div>}
        {moving && dockEdges.map((edge) => <div key={edge} aria-hidden="true" data-edge={edge} data-dock-edge={edge}
          data-target={target?.edge === edge && !target.before && !target.into || undefined} className="cx-drop-edge">{edge[0].toUpperCase() + edge.slice(1)}</div>)}
      </div>
    </DropContext.Provider>
  </DockContext.Provider>;
}
