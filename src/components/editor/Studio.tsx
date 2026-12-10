'use client';

import { Hint } from '@/components/ui/Hint';
import './studio.css';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, Maximize2, Minimize2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import Image from 'next/image';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/ui/Icon';
import { WorkspaceTour } from './WorkspaceTour';
import { Viewport } from './Viewport';
import type { ReferenceRequest } from './ReferenceMatch';
import { DevelopPanel } from './Develop';
import { LibraryPanel } from './LibraryPanel';
import { ExportDialog } from './ExportDialog';
import { Filmstrip } from './Filmstrip';
import { SettingsDialog } from './SettingsDialog';
import { Toaster, toast } from '@/components/ui/Toast';
import { ProUpsell } from '@/components/ui/ProGate';
import { toolAllowed, useEditor, usePrefs, type CompareMode, type LeftTab, type Sheet } from '@/store/editor';
import { canRedo, canUndo } from '@/lib/recipe/history';
import { saveProjectNow, sendToCompose, ACCEPT_ATTR } from '@/lib/editor-actions';
import { cloneRecipe } from '@/lib/recipe/recipe';

type Props = {
  mode?: 'free' | 'guided';
  task?: ReactNode;
  libraryTabs?: LeftTab[];
  empty?: ReactNode;
  title?: ReactNode;
  actions?: ReactNode;
  onOpenFile?: (file: File) => void;
  onSelectProject?: (id: string) => void;
  reference?: ReferenceRequest;
  /** save edits to the library even in guided mode (assignments) */
  autosave?: boolean;
};

export function Studio({ mode = 'free', task, libraryTabs, empty, title, actions, onOpenFile, onSelectProject, reference, autosave }: Props) {
  const sheet = useEditor((s) => s.sheet);
  const hasImage = useEditor((s) => !!s.image);
  const showFilmstrip = usePrefs((s) => s.showFilmstrip);
  const [focusMode, setFocusMode] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [settingsDialog, setSettingsDialog] = useState<'copy' | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const guided = mode === 'guided';

  const handleFile = (f: File | undefined) => { if (f && onOpenFile) onOpenFile(f); };

  useShortcuts({
    openFile: () => !guided && fileRef.current?.click(),
    exportImage: () => hasImage && setExporting(true),
    copySettings: () => hasImage && !guided && setSettingsDialog('copy'),
  });
  useAutosave(mode === 'free' || !!autosave);
  useEffect(() => {
    if (!focusMode) return;
    const exit = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open], [data-app-modal]')) setFocusMode(false);
    };
    window.addEventListener('keydown', exit);
    return () => window.removeEventListener('keydown', exit);
  }, [focusMode]);

  useEffect(() => {
    if (guided || !onOpenFile) return;
    let depth = 0;
    const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files');
    const enter = (e: DragEvent) => { if (hasFiles(e)) { depth++; setDragging(true); } };
    const leave = () => { depth = Math.max(0, depth - 1); if (!depth) setDragging(false); };
    const over = (e: DragEvent) => e.preventDefault();
    const drop = (e: DragEvent) => { e.preventDefault(); depth = 0; setDragging(false); handleFile(e.dataTransfer?.files[0]); };
    window.addEventListener('dragenter', enter); window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over); window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragenter', enter); window.removeEventListener('dragleave', leave); window.removeEventListener('dragover', over); window.removeEventListener('drop', drop); };
  });

  const mobileTabs: { id: Sheet; label: string; icon: IconName }[] = [
    ...(task ? [{ id: 'task' as Sheet, label: 'Task', icon: 'listChecks' as IconName }] : []),
    { id: 'adjust', label: 'Edit', icon: 'sliders' },
    ...(!guided ? [{ id: 'presets' as Sheet, label: 'Presets', icon: 'presets' as IconName }] : []),
    { id: 'history', label: 'History', icon: 'history' },
    { id: 'recipe', label: 'Recipe', icon: 'recipe' },
  ];

  return (
    <div className={`studio ${!guided && showFilmstrip && hasImage ? 'has-filmstrip' : ''}`} data-sheet={sheet} data-focus={!guided && focusMode && hasImage ? true : undefined} data-clarity-mask="True">
      <Topbar title={title} actions={actions} guided={guided} onOpen={() => fileRef.current?.click()} onExport={() => setExporting(true)}
        onCopy={() => setSettingsDialog('copy')} focusMode={!guided && focusMode && hasImage} onFocus={() => setFocusMode((value) => !value)} />
      <LibraryPanel tabs={libraryTabs ?? (guided ? ['history', 'recipe'] : undefined)}>
        {task && <div className="task-slot" data-task>{task}</div>}
      </LibraryPanel>
      <Viewport empty={empty} overlay={dragging ? <div className="drop-veil"><span>Drop to open</span></div> : null} />
      <DevelopPanel guided={guided} reference={reference} />
      {!guided && showFilmstrip && hasImage && <Filmstrip onSelect={onSelectProject} />}
      <nav className="mobile-tabs" data-tour="dock" aria-label="Panels" style={{ gridTemplateColumns: `repeat(${mobileTabs.length}, 1fr)` }}>
        {mobileTabs.map((t) => (
          <button key={t.id} type="button" className="mtab" aria-pressed={sheet === t.id || (t.id === 'history' && sheet === 'snapshots')}
            aria-controls={t.id === 'adjust' ? 'develop-adjustments' : 'develop-library'}
            onClick={() => {
              const s = useEditor.getState();
              const next = s.sheet === t.id || (t.id === 'history' && s.sheet === 'snapshots') ? '' : t.id;
              if (next && next !== 'adjust' && next !== 'task') s.setLeftTab(next as LeftTab);
              s.setSheet(next);
            }}>
            <Icon name={t.icon} size={18} /><span>{t.label}</span>
          </button>
        ))}
      </nav>
      <input ref={fileRef} type="file" accept={ACCEPT_ATTR} hidden onChange={(e) => { handleFile(e.target.files?.[0]); e.target.value = ''; }} />
      <ExportDialog open={exporting} onClose={() => setExporting(false)} />
      {settingsDialog && (
        <SettingsDialog title="Copy settings" action="Copy" onClose={() => setSettingsDialog(null)}
          onConfirm={(groups) => { usePrefs.getState().setClipboard({ recipe: cloneRecipe(useEditor.getState().recipe), groups }); setSettingsDialog(null); toast('Settings copied. Paste with Ctrl Shift V, or sync from the Library'); }} />
      )}
      <Toaster />
      <ProUpsell />
    </div>
  );
}

const COMPARE_NEXT: Record<CompareMode, CompareMode> = { off: 'split', split: 'side', side: 'off' };

function Topbar({ title, actions, guided, onOpen, onExport, onCopy, focusMode, onFocus }: { title?: ReactNode; actions?: ReactNode; guided: boolean; onOpen: () => void; onExport: () => void; onCopy: () => void; focusMode: boolean; onFocus: () => void }) {
  const history = useEditor((s) => s.history);
  const compare = useEditor((s) => s.compare);
  const holding = useEditor((s) => s.holding);
  const hasImage = useEditor((s) => !!s.image);
  const name = useEditor((s) => s.name);
  const source = useEditor((s) => s.source);
  const projectId = useEditor((s) => s.projectId);
  const clipboard = usePrefs((s) => s.clipboard);
  const showFilmstrip = usePrefs((s) => s.showFilmstrip);
  const router = useRouter();

  return (
    <header className="topbar develop-topbar">
      <Link className="brand" href="/" aria-label="ChromaLab home">
        <Image src="/brand/mark-64.png" width={24} height={24} alt="" priority />
        <span>ChromaLab</span>
      </Link>
      {!guided && (
        <nav className="modules" aria-label="Modules">
          <Link href="/editor?view=library" className="module" onClick={() => { void saveProjectNow(); }}><ChevronLeft size={15} className="mobile-back-icon" />Library</Link>
          <span className="module is-active" aria-current="page">Develop</span>
          <button type="button" className="module hide-sm" disabled={!hasImage}
            title="Open a rendered copy in Compose. It becomes a single pixel layer; your RAW edit here stays unchanged and editable."
            onClick={async () => { await saveProjectNow(); if (await sendToCompose()) { router.push('/compose'); toast('Opened a rendered copy in Compose. Your Develop edit is unchanged.'); } }}>Compose</button>
        </nav>
      )}
      <div className="doc">
        {title ?? (
          <>
            <label className="sr-only" htmlFor="doc-name">Photo name</label>
            <input id="doc-name" className="doc-name" value={name} spellCheck={false} autoComplete="off" disabled={!hasImage}
              onChange={(e) => useEditor.getState().setName(e.target.value)}
              onBlur={() => { if (projectId) saveProjectNow(); }}
              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
            {source && <span className="doc-meta mono">{source.raw ? 'RAW · ' : ''}{source.origW} × {source.origH}</span>}
          </>
        )}
      </div>
      <div className="studio-actions">
      <div className="tb-group" role="group" aria-label="History">
        <Hint text="Undo · Ctrl Z"><button className="icon-btn" type="button" aria-label="Undo" disabled={!canUndo(history)} onClick={() => useEditor.getState().undo()}><Icon name="undo" /></button></Hint>
        <Hint text="Redo · Ctrl Shift Z"><button className="icon-btn" type="button" aria-label="Redo" disabled={!canRedo(history)} onClick={() => useEditor.getState().redo()}><Icon name="redo" /></button></Hint>
      </div>
      <div className="tb-group" data-tour="compare" role="group" aria-label="Compare">
        <Hint text="Before and after · Y"><button className="icon-btn" type="button" aria-label={`Compare: ${compare === 'off' ? 'off' : compare === 'split' ? 'split view' : 'side by side'}`}
          aria-pressed={compare !== 'off'} disabled={!hasImage} onClick={() => useEditor.getState().setCompare(COMPARE_NEXT[compare])}>
          <Icon name={compare === 'side' ? 'sideBySide' : 'split'} />
        </button></Hint>
        <Hint text="Hold to see the original · \"><button className="icon-btn hide-xs" type="button" aria-label="Hold to show the original" aria-pressed={holding} disabled={!hasImage}
          onPointerDown={() => useEditor.getState().setHolding(true)}
          onPointerUp={() => useEditor.getState().setHolding(false)}
          onPointerLeave={() => useEditor.getState().setHolding(false)}
          onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); useEditor.getState().setHolding(true); } }}
          onKeyUp={() => useEditor.getState().setHolding(false)}><Icon name="eye" /></button></Hint>
        {!guided && <>
          <Hint text="Copy settings · Ctrl Shift C"><button className="icon-btn hide-sm" type="button" aria-label="Copy settings" disabled={!hasImage} onClick={onCopy}><Icon name="copy" /></button></Hint>
          <Hint text="Paste settings · Ctrl Shift V"><button className="icon-btn hide-sm" type="button" aria-label="Paste settings" disabled={!hasImage || !clipboard}
            onClick={() => clipboard && useEditor.getState().pasteSettings(clipboard.recipe, clipboard.groups)}><Icon name="paste" /></button></Hint>
          <Hint text="Filmstrip · F6"><button className="icon-btn hide-sm" type="button" aria-label="Show filmstrip" aria-pressed={showFilmstrip} disabled={!hasImage}
            onClick={() => usePrefs.getState().setShowFilmstrip(!showFilmstrip)}><Icon name="slideshow" /></button></Hint>
        </>}
      </div>
      <div className="tb-end">
        {actions}
        {!guided && <WorkspaceTour workspace="develop" ready={hasImage} />}
        {!guided && <Hint text={focusMode ? 'Exit focus view · Esc' : 'Focus view'}><Button type="button" size="icon" variant="ghost" className="hide-sm" aria-label="Focus view" aria-pressed={focusMode} disabled={!hasImage} onClick={onFocus}>{focusMode ? <Minimize2 /> : <Maximize2 />}</Button></Hint>}
        {!guided && <Hint text="Open a photo · Ctrl O"><button className="btn btn-quiet" type="button" aria-label="Open a photo" onClick={onOpen}><Icon name="open" /><span className="hide-sm">Open</span></button></Hint>}
        <button className="btn btn-primary" data-tour="export" type="button" disabled={!hasImage} onClick={onExport}><Icon name="download" />Export</button>
      </div>
      </div>
    </header>
  );
}

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && ((el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'range') || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || !!el.closest('[role="combobox"], [role="listbox"]') || el.isContentEditable);
};

function useShortcuts({ openFile: open, exportImage, copySettings }: { openFile: () => void; exportImage: () => void; copySettings: () => void }) {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector('dialog[open], [data-app-modal]')) return;
      const s = useEditor.getState();
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      if (mod && k === 'z') { if (typing(e.target)) return; e.preventDefault(); if (e.shiftKey) s.redo(); else s.undo(); return; }
      if (mod && k === 'y') { e.preventDefault(); s.redo(); return; }
      if (mod && k === 'o') { e.preventDefault(); open(); return; }
      if (mod && (k === 'e' || (k === 's' && !e.shiftKey))) { e.preventDefault(); exportImage(); return; }
      if (mod && e.shiftKey && k === 'c') { e.preventDefault(); copySettings(); return; }
      if (mod && e.shiftKey && k === 'v') { e.preventDefault(); const c = usePrefs.getState().clipboard; if (c && s.image) s.pasteSettings(c.recipe, c.groups); return; }
      if (typing(e.target) || mod || e.altKey || !s.image) return;
      const tool = (t: 'crop' | 'heal' | 'mask') => { if (toolAllowed(s.restriction, t)) s.setTool(s.tool === t ? 'none' : t); };
      if (e.key === '\\') { e.preventDefault(); s.setHolding(true); }
      else if (k === 'y') s.setCompare(COMPARE_NEXT[s.compare]);
      else if (k === 'w') s.setPicking(!s.picking);
      else if (k === 'r') tool('crop');
      else if (k === 'q') tool('heal');
      else if (k === 'm') tool('mask');
      else if (k === 'd') s.setTool('none');
      else if (k === 'o' && s.tool === 'mask') s.setShowMask(!s.showMask);
      else if (e.key === 'F6') { e.preventDefault(); usePrefs.getState().setShowFilmstrip(!usePrefs.getState().showFilmstrip); }
      else if (e.key === 'Enter' && s.tool !== 'none') s.setTool('none');
      else if (e.key === 'Escape') { if (s.picking) s.setPicking(false); else if (s.tool !== 'none') s.setTool('none'); else if (s.sheet) s.setSheet(''); }
    };
    const up = (e: KeyboardEvent) => { if (e.key === '\\') useEditor.getState().setHolding(false); };
    const blur = () => useEditor.getState().setHolding(false);
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', blur);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur); };
  });
}

/** Saves the open project shortly after each committed change. */
function useAutosave(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const unsub = useEditor.subscribe((s, p) => {
      if (!s.projectId) return;
      if (s.history !== p.history || s.name !== p.name || s.snapshots !== p.snapshots) {
        clearTimeout(t);
        t = setTimeout(() => saveProjectNow(), 700);
      }
    });
    const flush = () => { if (useEditor.getState().projectId) saveProjectNow(); };
    window.addEventListener('pagehide', flush);
    return () => { unsub(); clearTimeout(t); window.removeEventListener('pagehide', flush); };
  }, [enabled]);
}

