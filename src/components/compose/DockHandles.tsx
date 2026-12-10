'use client';

import { createContext, useContext, useRef, type PointerEvent } from 'react';
import { Grip, GripVertical } from 'lucide-react';
import { useComposeUI } from '@/lib/compose/ui';
import type { PanelGroup } from '@/lib/compose/workspace-layout';

/** What is being dragged: the toolbox, one panel (a tab or an icon), or a whole tab group. */
export type DockItem = 'tools' | { panel: PanelGroup } | { stack: string };
export type DockEvents = {
  start: (event: PointerEvent<HTMLElement>, item: DockItem, tap?: () => void) => void;
  move: (event: PointerEvent<HTMLElement>) => void;
  end: (event: PointerEvent<HTMLElement>) => void;
  cancel: () => void;
};
export const DockContext = createContext<DockEvents | null>(null);

/** Drop target under the pointer while something is dragged, so panels can draw a marker. */
export type DropTarget = { edge?: string; before?: string; into?: string; rail?: boolean; after?: boolean } | null;
export const DropContext = createContext<DropTarget>(null);

/**
 * Pointer handlers that drag `item` around the workspace. A press that does not move
 * counts as a click and runs `tap`, so tabs and icons stay clickable.
 */
export function useDockDrag(item: DockItem, tap?: () => void) {
  const drag = useContext(DockContext);
  if (!drag) return { onClick: tap };
  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => drag.start(event, item, tap),
    onPointerMove: drag.move,
    onPointerUp: drag.end,
    onPointerCancel: drag.cancel,
    // keyboard activation (Enter or Space) arrives as a click with no pointer press
    onClick: (event: React.MouseEvent) => { if (event.detail === 0) tap?.(); },
  };
}

export function DockGrip({ item, label, menu }: { item: DockItem; label: string; menu: () => void }) {
  const props = useDockDrag(item, menu);
  return <button type="button" className="cx-dock-grip" title={`Drag to move ${label}. Click for options.`}
    aria-label={`Move ${label}`} aria-haspopup="menu" {...props}
    onContextMenu={(event) => { event.preventDefault(); menu(); }}>
    {item === 'tools' ? <Grip size={16} aria-hidden="true" /> : <GripVertical size={14} aria-hidden="true" />}
  </button>;
}

export function openDockMenu(target: HTMLElement, id: string, at?: { x: number; y: number }) {
  const box = target.getBoundingClientRect();
  useComposeUI.getState().setMenu({ kind: 'dock', id, x: at?.x ?? box.left, y: at?.y ?? box.bottom + 4, doc: null });
}

export function ResizeGrip({ label, axis, direction, min, max, value, onResize, className = '' }: {
  label: string; axis: 'x' | 'y'; direction: 1 | -1; min: number; max: number; value: number;
  onResize: (value: number) => void; className?: string;
}) {
  const drag = useRef<{ target: HTMLElement; start: number; size: number; next: number } | null>(null);
  const clamp = (size: number) => Math.max(min, Math.min(max, Math.round(size)));
  const measure = (target: HTMLElement) => axis === 'x' ? target.offsetWidth : target.offsetHeight;
  const coord = (event: PointerEvent<HTMLDivElement>) => axis === 'x' ? event.clientX : event.clientY;
  function finish(commit: boolean) {
    const current = drag.current;
    if (!current) return;
    drag.current = null;
    delete current.target.dataset.resizing;
    current.target.style.removeProperty('--cx-size-preview');
    document.body.style.removeProperty('cursor');
    if (commit && current.next !== current.size) onResize(current.next);
  }
  return <div role="separator" tabIndex={0} aria-label={label} aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'}
    aria-valuemin={min} aria-valuemax={max} aria-valuenow={clamp(value)} className={`cx-resize-grip ${className}`} data-axis={axis}
    onPointerDown={(event) => {
      const target = event.currentTarget.parentElement;
      if (!target || event.button !== 0) return;
      event.preventDefault();
      const size = measure(target);
      drag.current = { target, start: coord(event), size, next: size };
      target.dataset.resizing = '';
      target.style.setProperty('--cx-size-preview', `${size}px`);
      document.body.style.cursor = axis === 'x' ? 'col-resize' : 'row-resize';
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={(event) => {
      const active = drag.current;
      if (!active) return;
      active.next = clamp(active.size + direction * (coord(event) - active.start));
      active.target.style.setProperty('--cx-size-preview', `${active.next}px`);
    }}
    onPointerUp={() => finish(true)} onPointerCancel={() => finish(false)} onLostPointerCapture={() => finish(true)}
    onKeyDown={(event) => {
      const target = event.currentTarget.parentElement;
      if (!target) return;
      const lower = axis === 'x' ? 'ArrowLeft' : 'ArrowUp';
      const higher = axis === 'x' ? 'ArrowRight' : 'ArrowDown';
      if (![lower, higher, 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const step = event.shiftKey ? 40 : 12;
      onResize(event.key === 'Home' ? min : event.key === 'End' ? max : clamp(measure(target) + (event.key === lower ? -1 : 1) * direction * step));
    }} />;
}

