'use client';

import { useEffect, useRef, useState } from 'react';
import { ProBadge } from '@/components/ui/ProGate';
import { Icon } from '@/components/ui/Icon';
import type { IconName } from '@/components/ui/icon-data';

export type MenuItem =
  | { sep: true }
  | { label: string; shortcut?: string; icon?: IconName; action?: () => void; disabled?: boolean; pro?: boolean; checked?: boolean; items?: MenuItem[] };

export function Items({ items, close, depth }: { items: MenuItem[]; close: () => void; depth: number }) {
  const [sub, setSub] = useState<number | null>(null);
  return (
    <ul className="cx-menu-list" role="menu" data-depth={depth}>
      {items.map((it, i) => {
        if ('sep' in it) return <li key={i} className="cx-menu-sep" role="separator" />;
        const hasSub = !!it.items?.length;
        return (
          <li key={i} role="none" className="cx-menu-li" onMouseEnter={() => setSub(hasSub && !it.disabled ? i : null)}>
            <button type="button" role="menuitem" className="cx-menu-item" disabled={it.disabled}
              aria-haspopup={hasSub ? 'menu' : undefined} aria-expanded={hasSub ? sub === i : undefined}
              onClick={() => { if (hasSub) { setSub(sub === i ? null : i); return; } close(); it.action?.(); }}
              onKeyDown={(e) => {
                if (hasSub && e.key === 'ArrowRight') {
                  const item = e.currentTarget.parentElement;
                  e.preventDefault();
                  setSub(i);
                  requestAnimationFrame(() => item?.querySelector<HTMLElement>('.cx-menu-list .cx-menu-item:not(:disabled)')?.focus());
                }
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  const all = [...(e.currentTarget.closest('.cx-menu-list')?.querySelectorAll(':scope > li > .cx-menu-item:not(:disabled)') ?? [])] as HTMLElement[];
                  const at = all.indexOf(e.currentTarget);
                  all[(at + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus();
                }
                if (e.key === 'ArrowLeft' && depth > 0) { e.preventDefault(); (e.currentTarget.closest('.cx-menu-list')?.parentElement?.querySelector(':scope > .cx-menu-item') as HTMLElement | null)?.focus(); }
              }}>
              <span className="cx-menu-check" aria-hidden="true">{it.checked ? '✓' : it.icon ? <Icon name={it.icon} size={15} /> : ''}</span>
              <span className="cx-menu-label">{it.label}{it.pro && <ProBadge />}</span>
              {it.shortcut && <span className="cx-menu-key">{it.shortcut}</span>}
              {hasSub && <span className="cx-menu-arrow" aria-hidden="true">›</span>}
            </button>
            {hasSub && !it.disabled && sub === i && <Items items={it.items!} close={close} depth={depth + 1} />}
          </li>
        );
      })}
    </ul>
  );
}

export function MenuBar({ menus }: { menus: { label: string; items: MenuItem[] }[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (open === null) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(null); (ref.current?.querySelectorAll('.cx-menu-top')[open] as HTMLElement | undefined)?.focus(); } };
    window.addEventListener('pointerdown', away); window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('pointerdown', away); window.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <nav className="cx-menubar" ref={ref} aria-label="Menu bar">
      {menus.map((m, i) => (
        <div key={m.label} className="cx-menu">
          <button type="button" className="cx-menu-top" aria-haspopup="menu" aria-expanded={open === i}
            onClick={() => setOpen(open === i ? null : i)}
            onMouseEnter={() => { if (open !== null) setOpen(i); }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(i); requestAnimationFrame(() => (ref.current?.querySelector('.cx-menu-list .cx-menu-item') as HTMLElement | null)?.focus()); }
              if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                const all = ref.current?.querySelectorAll<HTMLElement>('.cx-menu-top');
                const next = (i + (e.key === 'ArrowRight' ? 1 : menus.length - 1)) % menus.length;
                all?.[next]?.focus(); if (open !== null) setOpen(next);
              }
            }}>{m.label}</button>
          {open === i && <Items items={m.items} close={() => setOpen(null)} depth={0} />}
        </div>
      ))}
    </nav>
  );
}
