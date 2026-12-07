'use client';

import { CheckField } from '@/components/ui/CheckField';
import { useEffect, useRef, useState } from 'react';
import { SETTING_GROUPS, type SettingGroupId } from '@/lib/recipe/recipe';

const DEFAULT: SettingGroupId[] = ['basic', 'curves', 'color', 'grading', 'detail', 'optics', 'effects', 'calibration'];

/** Choose which groups of settings to copy, paste or sync. */
export function SettingsDialog({ title, action, note, onConfirm, onClose }: { title: string; action: string; note?: string; onConfirm: (groups: SettingGroupId[]) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [groups, setGroups] = useState<SettingGroupId[]>(DEFAULT);
  useEffect(() => { ref.current?.showModal(); }, []);
  const toggle = (id: SettingGroupId) => setGroups((g) => (g.includes(id) ? g.filter((x) => x !== id) : [...g, id]));
  return (
    <dialog ref={ref} className="dialog" onClose={onClose} aria-labelledby="settings-title">
      <form className="dialog-body" onSubmit={(e) => { e.preventDefault(); onConfirm(groups); }}>
        <header className="dialog-head"><h2 id="settings-title">{title}</h2></header>
        {note && <p className="muted">{note}</p>}
        <fieldset className="check-grid">
          <legend className="sr-only">Settings to include</legend>
          {SETTING_GROUPS.map((g) => (
            <CheckField key={g.id} label={g.label} checked={groups.includes(g.id)} onChange={() => toggle(g.id)} />
          ))}
        </fieldset>
        <div className="btn-row">
          <button type="button" className="chip chip-sm" onClick={() => setGroups(SETTING_GROUPS.map((g) => g.id))}>All</button>
          <button type="button" className="chip chip-sm" onClick={() => setGroups([])}>None</button>
        </div>
        <footer className="dialog-foot">
          <button type="button" className="btn btn-secondary" onClick={() => ref.current?.close()}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={!groups.length}>{action}</button>
        </footer>
      </form>
    </dialog>
  );
}
