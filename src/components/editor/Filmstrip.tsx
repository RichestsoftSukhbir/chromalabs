'use client';

import { Hint } from '@/components/ui/Hint';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/ui/Icon';
import { useEditor } from '@/store/editor';
import { CATALOG_EVENT, listProjects, type ProjectRecord } from '@/lib/storage';
import { saveProjectNow } from '@/lib/editor-actions';

/** Strip of library photos under the Develop view; click to switch, arrow keys with Ctrl to step. */
export function Filmstrip({ onSelect }: { onSelect?: (id: string) => void }) {
  const router = useRouter();
  const current = useEditor((s) => s.projectId);
  const [items, setItems] = useState<ProjectRecord[]>([]);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    const load = () => listProjects().then((p) => { if (alive) setItems(p); });
    load();
    window.addEventListener(CATALOG_EVENT, load);
    return () => { alive = false; window.removeEventListener(CATALOG_EVENT, load); };
  }, []);

  useEffect(() => {
    ref.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [current, items.length]);

  const go = async (id: string) => {
    if (id === current) return;
    await saveProjectNow();
    if (onSelect) onSelect(id); else router.push(`/editor?project=${id}`);
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
      const i = items.findIndex((p) => p.id === current);
      const next = items[i + (e.key === 'ArrowRight' ? 1 : -1)];
      if (next) { e.preventDefault(); go(next.id); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  return (
    <div className="filmstrip" ref={ref} role="listbox" aria-label="Library photos">
      {items.map((p) => (
        <Hint key={p.id} text={p.name}><button type="button" role="option" aria-selected={p.id === current} aria-current={p.id === current} className="film-item" onClick={() => go(p.id)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- local data URL thumbnail */}
          {p.thumbnail ? <img src={p.thumbnail} alt={p.name} /> : <span className="film-blank" />}
          {!!p.rating && <span className="film-badge mono">{'★'.repeat(p.rating)}</span>}
          {p.flag === 'pick' && <span className="film-flag"><Icon name="flagFill" size={10} /></span>}
        </button></Hint>
      ))}
    </div>
  );
}
