'use client';

import { Hint } from '@/components/ui/Hint';
import '@/components/editor/studio.css';
import './library.css';
import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon, type IconName } from '@/components/ui/Icon';
import { PanelLeft, PanelRight, Check, Images, Trash2, Upload, X } from 'lucide-react';
import { FieldSelect } from '@/components/ui/FieldSelect';
import { RangeField } from '@/components/ui/RangeField';
import { Progress } from '@/components/ui/progress';
import { Segmented } from '@/components/ui/Segmented';
import { Toaster, toast } from '@/components/ui/Toast';
import { WorkspaceTour } from '@/components/editor/WorkspaceTour';
import { SettingsDialog } from '@/components/editor/SettingsDialog';
import { ReferencePairDialog } from './ReferencePairDialog';
import { AlbumDialog } from './AlbumDialog';
import { BatchExportDialog } from './BatchExport';
import { Slideshow } from './Slideshow';
import { CATALOG_EVENT, deleteProject, getProject, listProjects, putProject, type ColorLabel, type Flag, type ProjectRecord } from '@/lib/storage';
import { ACCEPT_ATTR, importFiles, mergeHdr, openScene, refreshThumbnails, setRecipeFor } from '@/lib/editor-actions';
import { groupDuplicates } from '@/lib/analysis';
import { describeMeta } from '@/lib/exif';
import { STARTER_PRESETS } from '@/lib/recipe/presets';
import { applyPartial, defaultRecipe, normalize, pickGroups, changedKeys } from '@/lib/recipe/recipe';
import { useAlbums, useLibrary } from '@/store/library';
import { usePrefs } from '@/store/editor';
import { SCENES } from '@/lib/scenes';
import { useCompactWorkspace, useHydrated } from '@/lib/use-client';

type View = 'grid' | 'compare' | 'survey';
type Source = { kind: 'all' } | { kind: 'picks' } | { kind: 'rejected' } | { kind: 'edited' } | { kind: 'raw' } | { kind: 'album'; id: string };
type SortKey = 'added' | 'captured' | 'name' | 'rating' | 'sharpness';

const THUMB_MIN = 120;
const THUMB_MAX = 360;

const SORTS: { value: SortKey; label: string }[] = [
  { value: 'added', label: 'Recently added' }, { value: 'captured', label: 'Capture time' },
  { value: 'name', label: 'Name' }, { value: 'rating', label: 'Rating' }, { value: 'sharpness', label: 'Sharpness' },
];
const FLAGS = [{ value: 'any', label: 'Any flag' }, { value: 'pick', label: 'Picked' },
  { value: 'reject', label: 'Rejected' }, { value: 'none', label: 'Unflagged' }] as const;

const LABELS: { id: Exclude<ColorLabel, null>; color: string; key: string }[] = [
  { id: 'red', color: '#d9534f', key: '6' }, { id: 'yellow', color: '#d8c447', key: '7' }, { id: 'green', color: '#5aa85a', key: '8' },
  { id: 'blue', color: '#4a7fd0', key: '9' }, { id: 'purple', color: '#8a63c9', key: '' },
];

export function LibraryView({ onOpenMatched }: { onOpenMatched: (original: File, reference: File) => Promise<boolean> }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const compact = useCompactWorkspace();
  const [items, setItems] = useState<ProjectRecord[] | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [view, setView] = useState<View>('grid');
  const [source, setSource] = useState<Source>({ kind: 'all' });
  const [query, setQuery] = useState('');
  const [minRating, setMinRating] = useState(0);
  const [flagFilter, setFlagFilter] = useState<'any' | 'pick' | 'reject' | 'none'>('any');
  const [labelFilter, setLabelFilter] = useState<ColorLabel | 'any'>('any');
  const [sort, setSort] = useState<SortKey>('added');
  const [thumb, setThumb] = useState(200);
  const [importing, setImporting] = useState<{ done: number; total: number } | null>(null);
  const [dialog, setDialog] = useState<null | 'album' | 'sync' | 'export' | 'duplicates' | 'cull' | 'delete' | 'slideshow'>(null);
  const [matching, setMatching] = useState(false);
  const [albumToRemove, setAlbumToRemove] = useState<string | null>(null);
  const newAlbum = useRef<HTMLButtonElement>(null);
  const [desktopPanel, setDesktopPanel] = useState(true);
  const [mobilePanel, setMobilePanel] = useState(false);
  const panel = compact ? mobilePanel : desktopPanel;
  const setPanel = compact ? setMobilePanel : setDesktopPanel;
  const [catalog, setCatalog] = useState(true);
  const searchRef = useRef<HTMLInputElement>(null);
  const albums = useAlbums((s) => s.albums);
  const userPresets = useLibrary((s) => s.presets);
  const clipboard = usePrefs((s) => s.clipboard);
  const fileRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const importLock = useRef(false);

  const load = useCallback(() => { listProjects().then(setItems); }, []);
  useEffect(() => {
    load();
    window.addEventListener(CATALOG_EVENT, load);
    return () => window.removeEventListener(CATALOG_EVENT, load);
  }, [load]);

  const visible = useMemo(() => {
    if (!items) return [];
    const q = query.trim().toLowerCase();
    const album = source.kind === 'album' ? albums.find((a) => a.id === source.id) : null;
    const list = items.filter((p) => {
      if (source.kind === 'picks' && p.flag !== 'pick') return false;
      if (source.kind === 'rejected' && p.flag !== 'reject') return false;
      if (source.kind === 'edited' && !changedKeys(normalize(p.recipe)).length) return false;
      if (source.kind === 'raw' && !p.raw) return false;
      if (album && !album.ids.includes(p.id)) return false;
      if ((p.rating ?? 0) < minRating) return false;
      if (flagFilter !== 'any' && (flagFilter === 'none' ? !!p.flag : p.flag !== flagFilter)) return false;
      if (labelFilter !== 'any' && p.label !== labelFilter) return false;
      if (q) {
        const hay = [p.name, ...(p.keywords ?? []), p.meta?.make, p.meta?.model, p.meta?.lens].filter(Boolean).join(' ').toLowerCase();
        if (!q.split(/\s+/).every((t) => hay.includes(t))) return false;
      }
      return true;
    });
    const by: Record<SortKey, (a: ProjectRecord, b: ProjectRecord) => number> = {
      added: (a, b) => b.createdAt - a.createdAt,
      captured: (a, b) => (b.meta?.capturedAt ?? b.createdAt) - (a.meta?.capturedAt ?? a.createdAt),
      name: (a, b) => a.name.localeCompare(b.name),
      rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0),
      sharpness: (a, b) => (b.sharpness ?? 0) - (a.sharpness ?? 0),
    };
    return list.sort(by[sort]);
  }, [items, query, source, albums, minRating, flagFilter, labelFilter, sort]);

  const primaryId = anchor && selected.includes(anchor) ? anchor : selected[0];
  const primary = items?.find((p) => p.id === primaryId) ?? null;
  const hasFilters = !!(query || minRating || flagFilter !== 'any' || labelFilter !== 'any');
  const clearFilters = () => { setQuery(''); setMinRating(0); setFlagFilter('any'); setLabelFilter('any'); };
  const sel = useMemo(() => (items ?? []).filter((p) => selected.includes(p.id)), [items, selected]);

  const update = async (ids: string[], patch: (p: ProjectRecord) => Partial<ProjectRecord>) => {
    for (const id of ids) { const p = await getProject(id); if (p) await putProject({ ...p, ...patch(p) }); }
  };

  const open = (id: string) => router.push(`/editor?project=${id}`);

  const doImport = async (files: FileList | File[] | null) => {
    const list = [...(files ?? [])];
    if (!list.length || importLock.current) return;
    importLock.current = true;
    setImporting({ done: 0, total: list.length });
    try {
      const ids = await importFiles(list, (done, total) => setImporting({ done, total }));
      if (ids.length) {
        toast(`Imported ${ids.length} photo${ids.length > 1 ? 's' : ''}`);
        setSelected(ids); setAnchor(ids[0]); setView('grid');
      }
      if (source.kind === 'album') useAlbums.getState().add(source.id, ids);
    } finally {
      importLock.current = false; setImporting(null);
    }
  };

  // drag files anywhere onto the library
  useEffect(() => {
    const over = (e: DragEvent) => { if ([...(e.dataTransfer?.types ?? [])].includes('Files')) e.preventDefault(); };
    const drop = (e: DragEvent) => { if (!e.dataTransfer?.files.length) return; e.preventDefault(); doImport(e.dataTransfer.files); };
    window.addEventListener('dragover', over); window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop); };
  });

  const click = (e: React.MouseEvent, id: string) => {
    if (e.shiftKey && anchor) {
      const ids = visible.map((p) => p.id);
      const [a, b] = [ids.indexOf(anchor), ids.indexOf(id)].sort((x, y) => x - y);
      setSelected(a < 0 ? [id] : ids.slice(a, b + 1));
      if (a < 0) setAnchor(id);
    } else if (e.metaKey || e.ctrlKey) {
      setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
      setAnchor(id);
    } else {
      setSelected([id]); setAnchor(id);
    }
  };

  // keyboard: ratings, flags, labels, navigation (Lightroom conventions)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.defaultPrevented || t.isContentEditable || t.closest('input, textarea, select, [role="combobox"], [role="listbox"]:not(.lib-grid), [role="tablist"]') || document.querySelector('dialog[open], [data-app-modal]') || dialog === 'slideshow') return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'o') { e.preventDefault(); fileRef.current?.click(); return; }
      if (mod && key === 'a') { e.preventDefault(); setSelected(visible.map((p) => p.id)); return; }
      if (mod || e.altKey || t.closest('button:not(.tile), a')) return;
      if (key === '/') { e.preventDefault(); searchRef.current?.focus(); return; }
      if (key === 'c') { setView('compare'); return; }
      if (key === 'n') { setView('survey'); return; }
      if (key === 'g') { setView('grid'); return; }
      if (!selected.length) return;
      if (/^[0-5]$/.test(e.key)) update(selected, () => ({ rating: +e.key }));
      else if (e.key.toLowerCase() === 'p') update(selected, () => ({ flag: 'pick' }));
      else if (e.key.toLowerCase() === 'x') update(selected, () => ({ flag: 'reject' }));
      else if (e.key.toLowerCase() === 'u') update(selected, () => ({ flag: null }));
      else if (['6', '7', '8', '9'].includes(e.key)) { const l = LABELS.find((x) => x.key === e.key)!.id; update(selected, (p) => ({ label: p.label === l ? null : l })); }
      else if (e.key === 'Enter' || key === 'd') {
        const id = t.closest<HTMLButtonElement>('.tile')?.dataset.id ?? primaryId;
        if (id) { e.preventDefault(); open(id); }
      }
      else if (e.key === 'Delete' || e.key === 'Backspace') setDialog('delete');
      else if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        const ids = visible.map((p) => p.id);
        const i = ids.indexOf(primaryId ?? '');
        const grid = document.querySelector('.lib-grid');
        const cols = grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').length : 1;
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' ? cols : -cols;
        const next = ids[Math.min(ids.length - 1, Math.max(0, i + d))];
        if (next) {
          setSelected([next]); setAnchor(next);
          const tile = document.querySelector<HTMLButtonElement>(`[data-id="${CSS.escape(next)}"]`);
          if (t.closest('.tile')) tile?.focus({ preventScroll: true });
          tile?.scrollIntoView({ block: 'nearest' });
        }
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const count = (fn: (p: ProjectRecord) => boolean) => (items ?? []).filter(fn).length;
  const sources: { s: Source; label: string; icon: IconName; n: number }[] = [
    { s: { kind: 'all' }, label: 'All photos', icon: 'grid', n: items?.length ?? 0 },
    { s: { kind: 'picks' }, label: 'Picks', icon: 'flagFill', n: count((p) => p.flag === 'pick') },
    { s: { kind: 'rejected' }, label: 'Rejected', icon: 'reject', n: count((p) => p.flag === 'reject') },
    { s: { kind: 'edited' }, label: 'Edited', icon: 'sliders', n: count((p) => changedKeys(normalize(p.recipe)).length > 0) },
    { s: { kind: 'raw' }, label: 'RAW files', icon: 'aperture', n: count((p) => !!p.raw) },
  ];
  const sameSource = (a: Source, b: Source) => a.kind === b.kind && (a.kind !== 'album' || (b.kind === 'album' && a.id === b.id));
  const chooseSource = (next: Source) => {
    if (sameSource(source, next)) return;
    setSource(next); setSelected([]); setAnchor(null); setView('grid');
  };

  return (
    <div className="library" data-catalog={catalog ? undefined : 'hidden'} data-inspector={panel ? undefined : 'hidden'} data-selection={primary ? true : undefined} data-clarity-mask="True">
      <header className="topbar">
        <Link className="brand" href="/" aria-label="ChromaLab home"><Image src="/brand/mark-64.png" width={24} height={24} alt="" priority /><span>ChromaLab</span></Link>
        <nav className="modules" aria-label="Modules">
          <span className="module is-active" aria-current="page">Library</span>
          <button type="button" className="module" disabled={!primary} onClick={() => primary && open(primary.id)}>Develop</button>
          <Link className="module" href="/compose">Compose</Link>
        </nav>
        <div className="lib-search">
          <Icon name="search" size={14} />
          <label className="sr-only" htmlFor="lib-q">Search photos</label>
          <input ref={searchRef} id="lib-q" placeholder="Search name, keyword or camera" value={query} onChange={(e) => setQuery(e.target.value)} />
          {query && <button type="button" className="search-clear" aria-label="Clear search" onClick={() => { setQuery(''); searchRef.current?.focus(); }}><X size={14} /></button>}
        </div>
        <div className="tb-end">
          <WorkspaceTour workspace="library" ready={items !== null} />
          <Hint text="Toggle catalog"><button type="button" className="icon-btn" aria-label="Catalog panel" aria-pressed={catalog} onClick={() => setCatalog(!catalog)}><PanelLeft size={16} /></button></Hint>
          <button type="button" className="btn btn-quiet hide-sm" onClick={() => setDialog('slideshow')} disabled={!visible.length}><Icon name="play" />Slideshow</button>
          <button type="button" className="btn btn-quiet hide-sm" onClick={() => folderRef.current?.click()}><Icon name="folder" />Import folder</button>
          <Hint text="Match a reference photo"><button type="button" className="btn btn-secondary" aria-label="Match a reference photo" onClick={() => setMatching(true)}>
            <Images size={15} aria-hidden="true" /><span className="hide-sm">Match reference</span>
          </button></Hint>
          <button type="button" className="btn btn-primary" data-tour="import" onClick={() => fileRef.current?.click()}><Icon name="importPhotos" />Import</button>
        </div>
        <input ref={fileRef} type="file" accept={ACCEPT_ATTR} multiple hidden onChange={(e) => { doImport(e.target.files); e.target.value = ''; }} />
        <input ref={folderRef} type="file" multiple hidden {...{ webkitdirectory: '' }} onChange={(e) => { doImport([...(e.target.files ?? [])].filter((f) => /\.(jpe?g|png|webp|avif|tiff?|dng|cr2|cr3|nef|nrw|arw|raf|orf|rw2|rwl|pef|srw|3fr|iiq|x3f|raw)$/i.test(f.name))); e.target.value = ''; }} />
      </header>
      {matching && <ReferencePairDialog onClose={() => setMatching(false)} onOpenMatched={onOpenMatched} />}

      <aside className="lib-side" aria-label="Catalog" hidden={!catalog}>
        <div className="lib-side-group">
          <div className="lib-side-label">Catalog</div>
          {sources.map((x) => (
            <button key={x.label} type="button" className="lib-src" aria-current={sameSource(source, x.s) ? 'true' : undefined} onClick={() => chooseSource(x.s)}>
              <Icon name={x.icon} size={14} /><span>{x.label}</span><span className="mono muted">{x.n}</span>
            </button>
          ))}
        </div>
        <div className="lib-side-group">
          <div className="lib-side-label">Albums
            <Hint text="Create an album"><button ref={newAlbum} type="button" className="icon-btn icon-btn-sm" aria-label="New album"
              aria-haspopup="dialog" onClick={() => setDialog('album')}><Icon name="plus" size={14} /></button></Hint>
          </div>
          {hydrated && albums.map((a) => (
            <div key={a.id} className="lib-album">
              <button type="button" className="lib-src" aria-current={source.kind === 'album' && source.id === a.id ? 'true' : undefined} onClick={() => chooseSource({ kind: 'album', id: a.id })}>
                <Icon name="folder" size={14} /><span>{a.name}</span><span className="mono muted">{a.ids.length}</span>
              </button>
              <Hint text="Add selected photos"><button type="button" className="icon-btn icon-btn-sm" aria-label={`Add selection to ${a.name}`} disabled={!selected.length} onClick={() => { useAlbums.getState().add(a.id, selected); toast(`Added ${selected.length} to ${a.name}`); }}><Icon name="plus" size={12} /></button></Hint>
              <Hint text="Remove album"><button type="button" className="icon-btn icon-btn-sm" aria-label={`Remove album ${a.name}`} aria-haspopup="dialog"
                onClick={() => setAlbumToRemove(a.id)}><Icon name="trash" size={12} /></button></Hint>
            </div>
          ))}
          {hydrated && !albums.length && <p className="lib-note">Group photos into albums. Select photos, then press +</p>}
        </div>
        <div className="lib-side-group">
          <div className="lib-side-label">Tools</div>
          <button type="button" className="lib-src" onClick={() => setDialog('duplicates')}><Icon name="duplicate" size={14} /><span>Find duplicates</span></button>
          <button type="button" className="lib-src" onClick={() => setDialog('cull')}><Icon name="target" size={14} /><span>Cull blurry shots</span></button>
          <Hint text="Select 2 to 5 bracketed exposures"><button type="button" className="lib-src" disabled={sel.length < 2 || sel.length > 5}
            onClick={async () => { toast('Merging exposures', 2000); const id = await mergeHdr(selected); if (id) { toast('HDR merge added to the library'); setSelected([id]); setAnchor(id); } }}>
            <Icon name="merge" size={14} /><span>HDR merge</span></button></Hint>
        </div>
      </aside>

      <main className="lib-main">
        <div className="lib-filters" data-tour="filters" role="group" aria-label="Library view and filters">
          <Segmented<View> label="View" value={view} onChange={setView} className="seg-xs lib-view-tabs"
            options={[{ value: 'grid', label: 'Grid', title: 'Grid · G' }, { value: 'compare', label: 'Compare', title: 'Compare two · C' }, { value: 'survey', label: 'Survey', title: 'Survey selection · N' }]} />
          <div className="lib-stars lib-filter-rating" role="group" aria-label="Minimum rating">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" className="star-btn" aria-label={`At least ${n} star${n > 1 ? 's' : ''}`} aria-pressed={minRating >= n} onClick={() => setMinRating(minRating === n ? 0 : n)}>
                <Icon name={minRating >= n ? 'starFill' : 'star'} size={14} />
              </button>
            ))}
          </div>
          <div className="lib-filter-select"><FieldSelect label="Filter by flag" value={flagFilter} onChange={setFlagFilter} options={FLAGS} /></div>
          <div className="lib-labels" role="group" aria-label="Color label">
            {LABELS.map((l) => (
              <button key={l.id} type="button" className="label-dot" style={{ background: l.color }} aria-label={`${l.id} label`} aria-pressed={labelFilter === l.id} onClick={() => setLabelFilter(labelFilter === l.id ? 'any' : l.id)} />
            ))}
          </div>
          <div className="lib-filter-select"><FieldSelect label="Sort photos" value={sort} onChange={setSort} options={SORTS} /></div>
          {hasFilters && <button type="button" className="btn btn-quiet btn-sm" onClick={clearFilters}>Clear filters</button>}
          <div className="lib-size">
            <Icon name="grid" size={14} />
            <RangeField label="Thumbnail size" min={THUMB_MIN} max={THUMB_MAX} step={8} value={thumb} onChange={setThumb} suffix=" px" compact />
          </div>
          <span className="mono muted lib-count">{visible.length} shown · {selected.length} selected</span>
          <Hint text="Toggle metadata"><button type="button" className="icon-btn icon-btn-sm" aria-pressed={panel} aria-label="Metadata panel" data-tour="metadata" onClick={() => setPanel(!panel)}><PanelRight size={16} /></button></Hint>
        </div>

        {importing && <div className="lib-progress"><Progress max={importing.total} value={importing.done} aria-label="Import progress" /><span>Importing {importing.done} of {importing.total}</span></div>}

        {!items ? (
          <p className="lib-blank text-fg-2" role="status">Loading Library…</p>
        ) : !items.length ? (
          <EmptyLibrary onImport={() => fileRef.current?.click()} onFolder={() => folderRef.current?.click()} onSample={async (id) => { const pid = await openScene(id); if (pid) open(pid); }} />
        ) : items && !visible.length && view === 'grid' ? (
          <div className="lib-blank"><h1>No photos in this view</h1><p>{hasFilters ? 'Clear the filters to show more photos.' : 'Choose another catalog view to find photos.'}</p>
            {hasFilters && <button type="button" className="btn btn-secondary" onClick={clearFilters}>Clear filters</button>}
          </div>
        ) : view === 'grid' ? (
          <div className="lib-grid" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${thumb}px, 1fr))` }} role="listbox" aria-multiselectable="true" aria-label="Photos"
            onClick={(e) => { if (e.target === e.currentTarget) { setSelected([]); setAnchor(null); } }}>
            {visible.map((p) => <Tile key={p.id} p={p} selected={selected.includes(p.id)} onClick={(e) => click(e, p.id)} onOpen={() => open(p.id)} />)}
          </div>
        ) : (
          <CompareView onGrid={() => setView('grid')} items={view === 'compare' ? sel.slice(0, 2) : sel.slice(0, 12)} survey={view === 'survey'} onOpen={open}
            onRate={(id, r) => update([id], () => ({ rating: r }))} onFlag={(id, f) => update([id], () => ({ flag: f }))} />
        )}
      </main>

      {primary && <div className="lib-mobile-selection">
        <span>{sel.length > 1 ? `${sel.length} selected` : primary.name}</span>
        <button type="button" className="btn btn-secondary" aria-expanded={mobilePanel} aria-controls="library-metadata" onClick={() => setMobilePanel(!mobilePanel)}>Details</button>
        <button type="button" className="btn btn-primary" onClick={() => open(primary.id)}>Develop</button>
      </div>}
      {panel && (
        <aside id="library-metadata" className="lib-info" aria-label="Photo info">
          <div className="lib-info-heading"><h2>Metadata</h2><button type="button" className="icon-btn lib-info-close" aria-label="Close metadata" onClick={() => setPanel(false)}><X size={17} /></button></div>
          {sel.length > 1 ? (
            <BatchPanel count={sel.length}
              onRate={(r) => update(selected, () => ({ rating: r }))}
              onFlag={(f) => update(selected, () => ({ flag: f }))}
              onLabel={(l) => update(selected, () => ({ label: l }))}
              onKeyword={(k) => update(selected, (p) => ({ keywords: [...new Set([...(p.keywords ?? []), k])] }))}
              presets={[...STARTER_PRESETS, ...(hydrated ? userPresets : [])]}
              onPreset={async (pid) => {
                const pr = [...STARTER_PRESETS, ...userPresets].find((x) => x.id === pid);
                if (!pr) return;
                await setRecipeFor(selected, (r) => applyPartial(r, pr.recipe));
                toast(`Applied ${pr.name} to ${selected.length} photos`); refreshThumbnails(selected);
              }}
              canPaste={!!clipboard}
              onPaste={async () => { if (!clipboard) return; await setRecipeFor(selected, (r) => pickGroups(clipboard.recipe, r, clipboard.groups)); toast('Pasted settings'); refreshThumbnails(selected); }}
              onSync={() => setDialog('sync')}
              onReset={async () => { await setRecipeFor(selected, () => defaultRecipe()); toast('Edits reset'); refreshThumbnails(selected); }}
              onExport={() => setDialog('export')}
              onDelete={() => setDialog('delete')}
            />
          ) : primary ? (
            <InfoPanel p={primary} onOpen={() => open(primary.id)} onChange={(patch) => update([primary.id], () => patch)} onExport={() => setDialog('export')} onDelete={() => setDialog('delete')} />
          ) : (
            <div className="lib-info-guide">
              <p>Select a photo to see its metadata, rating, and flags.</p>
              <dl><div><dt>Open in Develop</dt><dd><kbd>Enter</kbd></dd></div><div><dt>Rate</dt><dd><kbd>0</kbd>–<kbd>5</kbd></dd></div><div><dt>Pick or reject</dt><dd><kbd>P</kbd> <kbd>X</kbd></dd></div><div><dt>Search</dt><dd><kbd>/</kbd></dd></div></dl>
            </div>
          )}
        </aside>
      )}

      <AlbumDialog open={dialog === 'album'} count={sel.length} returnFocus={newAlbum} onClose={() => setDialog(null)}
        onCreate={(name) => {
          const id = useAlbums.getState().create(name, sel.map((photo) => photo.id));
          clearFilters();
          setSource({ kind: 'album', id });
          setView('grid');
          toast(`Created “${name}”`);
        }} />
      {albumToRemove && (
        <ConfirmDialog title={`Remove “${albums.find((album) => album.id === albumToRemove)?.name ?? 'this album'}”?`} action="Remove album"
          body="Photos in this album will still be available under All photos."
          onClose={() => setAlbumToRemove(null)} onConfirm={async () => {
            useAlbums.getState().remove(albumToRemove);
            if (source.kind === 'album' && source.id === albumToRemove) chooseSource({ kind: 'all' });
            toast('Album removed');
          }} />
      )}
      {dialog === 'sync' && primary && (
        <SettingsDialog title={`Sync settings from “${primary.name}”`} action={`Sync to ${sel.length - 1} photos`}
          note="The highlighted photo's settings are copied to every other selected photo."
          onClose={() => setDialog(null)}
          onConfirm={async (groups) => {
            const others = selected.filter((id) => id !== primary.id);
            await setRecipeFor(others, (r) => pickGroups(normalize(primary.recipe), r, groups));
            setDialog(null); toast(`Synced ${others.length} photos`); refreshThumbnails(others);
          }} />
      )}
      {dialog === 'export' && <BatchExportDialog ids={sel.length ? selected : primary ? [primary.id] : []} onClose={() => setDialog(null)} />}
      {dialog === 'duplicates' && <DuplicatesDialog items={items ?? []} onClose={() => setDialog(null)} onSelect={(ids) => { setSelected(ids); setAnchor(ids[0]); }} onReject={(ids) => update(ids, () => ({ flag: 'reject' }))} />}
      {dialog === 'cull' && <CullDialog items={visible} onClose={() => setDialog(null)} onReject={(ids) => update(ids, () => ({ flag: 'reject' }))} />}
      {dialog === 'delete' && (
        <ConfirmDialog title={`Remove ${sel.length || 1} photo${sel.length > 1 ? 's' : ''} from the library?`} action="Remove"
          body="This removes the local library copy and its saved edits. Your files outside ChromaLab stay where they are."
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            const removed: string[] = [];
            try {
              for (const { id } of sel) { await deleteProject(id); removed.push(id); }
            } finally {
              useAlbums.getState().forget(removed);
              setSelected((ids) => ids.filter((id) => !removed.includes(id)));
              setAnchor((id) => id && removed.includes(id) ? null : id);
            }
            toast(`Removed ${removed.length} ${removed.length === 1 ? 'photo' : 'photos'}`);
          }} />
      )}
      {dialog === 'slideshow' && <Slideshow items={sel.length > 1 ? sel : visible} onClose={() => setDialog(null)} />}
      <Toaster />
    </div>
  );
}

function Tile({ p, selected, onClick, onOpen }: { p: ProjectRecord; selected: boolean; onClick: (e: React.MouseEvent) => void; onOpen: () => void }) {
  const edited = changedKeys(normalize(p.recipe)).length > 0;
  const label = LABELS.find((item) => item.id === p.label);
  const rating = p.rating ?? 0;
  return (
    <Hint text={`${p.name}\n${describeMeta(p.meta)}`}><button type="button" role="option" aria-selected={selected} data-id={p.id} className={`tile ${p.flag === 'reject' ? 'is-rejected' : ''}`}
      onClick={onClick} onDoubleClick={onOpen}>
      <span className="tile-img">
        {/* eslint-disable-next-line @next/next/no-img-element -- library thumbnails are local data URLs */}
        {p.thumbnail ? <img src={p.thumbnail} alt="" loading="lazy" /> : <span className="film-blank" />}
        {p.raw && <span className="tile-format">RAW</span>}
        <span className="tile-selection" aria-hidden="true"><Check size={14} strokeWidth={2.5} /></span>
      </span>
      <span className="tile-caption">
        <span className="tile-meta">
          <span className="tile-name">{p.name}</span>
          <span className="tile-badges">
            {edited && <Icon name="sliders" size={13} label="Edited" />}
            {p.flag === 'pick' && <Icon name="flagFill" size={13} label="Picked" />}
            {p.flag === 'reject' && <Icon name="reject" size={13} label="Rejected" />}
            {label && <span className="label-dot is-small" style={{ background: label.color }} aria-label={`${label.id} label`} />}
          </span>
        </span>
        <span className="tile-details">
          <span>{p.width} × {p.height}</span>
          <span className={rating ? 'tile-rating' : undefined}>
            {rating ? <><Icon name="starFill" size={12} /> <span aria-label={`${rating} out of 5 stars`}>{rating}/5</span></> : 'Unrated'}
          </span>
        </span>
      </span>
    </button></Hint>
  );
}

function Stars({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="lib-stars" role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} className="star-btn" aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={() => onChange(value === n ? 0 : n)}>
          <Icon name={value >= n ? 'starFill' : 'star'} size={16} />
        </button>
      ))}
    </div>
  );
}

function FlagButtons({ value, onChange }: { value: Flag | undefined; onChange: (f: Flag) => void }) {
  return (
    <div className="btn-row">
      <button type="button" className="chip" aria-pressed={value === 'pick'} onClick={() => onChange(value === 'pick' ? null : 'pick')}><Icon name="flagFill" size={12} /> Pick</button>
      <button type="button" className="chip" aria-pressed={value === 'reject'} onClick={() => onChange(value === 'reject' ? null : 'reject')}><Icon name="reject" size={12} /> Reject</button>
    </div>
  );
}

function LabelButtons({ value, onChange }: { value: ColorLabel | undefined; onChange: (l: ColorLabel) => void }) {
  return (
    <div className="lib-labels" role="radiogroup" aria-label="Color label">
      {LABELS.map((l) => (
        <button key={l.id} type="button" role="radio" aria-checked={value === l.id} className="label-dot" style={{ background: l.color }} aria-label={`${l.id} label`} onClick={() => onChange(value === l.id ? null : l.id)} />
      ))}
    </div>
  );
}

function KeywordEditor({ value, onChange }: { value: string[]; onChange: (k: string[]) => void }) {
  const [draft, setDraft] = useState('');
  return (
    <div className="kw">
      {value.map((k) => <span key={k} className="kw-chip">{k}<button type="button" aria-label={`Remove ${k}`} onClick={() => onChange(value.filter((x) => x !== k))}><Icon name="x" size={10} /></button></span>)}
      <input className="input input-sm" aria-label="Add keyword" placeholder="Add keyword" value={draft} onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ',') && draft.trim()) { e.preventDefault(); onChange([...new Set([...value, ...draft.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)])]); setDraft(''); } }} />
    </div>
  );
}

function InfoPanel({ p, onOpen, onChange, onExport, onDelete }: { p: ProjectRecord; onOpen: () => void; onChange: (patch: Partial<ProjectRecord>) => void; onExport: () => void; onDelete: () => void }) {
  const m = p.meta ?? {};
  const rows: [string, string | undefined][] = [
    ['Camera', [m.make, m.model].filter(Boolean).join(' ') || undefined],
    ['Lens', m.lens],
    ['Exposure', describeMeta(m) || undefined],
    ['Captured', m.capturedAt ? new Date(m.capturedAt).toLocaleString() : undefined],
    ['Size', `${p.width} × ${p.height}${p.fileSize ? ` · ${(p.fileSize / 1048576).toFixed(1)} MB` : ''}`],
    ['File', p.source.kind === 'scene' ? 'Sample photo' : p.source.fileName],
    ['Sharpness', p.sharpness !== undefined ? p.sharpness.toFixed(0) : undefined],
  ];
  return (
    <div className="info">
      {/* eslint-disable-next-line @next/next/no-img-element -- local data URL thumbnail */}
      {p.thumbnail && <img className="info-img" src={p.thumbnail} alt="" />}
      <input className="info-name" aria-label="Photo name" defaultValue={p.name} key={p.id} onBlur={(e) => e.target.value.trim() && e.target.value !== p.name && onChange({ name: e.target.value.trim() })} />
      <Stars value={p.rating ?? 0} onChange={(rating) => onChange({ rating })} />
      <FlagButtons value={p.flag} onChange={(flag) => onChange({ flag })} />
      <LabelButtons value={p.label} onChange={(label) => onChange({ label })} />
      <div className="info-sec"><div className="lib-side-label">Keywords</div><KeywordEditor value={p.keywords ?? []} onChange={(keywords) => onChange({ keywords })} /></div>
      <dl className="info-meta">
        {rows.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        {m.gps && <div><dt>Location</dt><dd><a href={`https://www.openstreetmap.org/?mlat=${m.gps.lat}&mlon=${m.gps.lon}#map=14/${m.gps.lat}/${m.gps.lon}`} target="_blank" rel="noreferrer">{m.gps.lat.toFixed(4)}, {m.gps.lon.toFixed(4)}</a></dd></div>}
      </dl>
      <div className="btn-col">
        <button type="button" className="btn btn-primary" onClick={onOpen}><Icon name="sliders" />Edit in Develop</button>
        <button type="button" className="btn btn-secondary" onClick={onExport}><Icon name="download" />Export</button>
        <button type="button" className="btn btn-quiet" onClick={onDelete}><Icon name="trash" />Remove</button>
      </div>
    </div>
  );
}

function BatchPanel(props: {
  count: number; presets: { id: string; name: string }[]; canPaste: boolean;
  onRate: (r: number) => void; onFlag: (f: Flag) => void; onLabel: (l: ColorLabel) => void; onKeyword: (k: string) => void;
  onPreset: (id: string) => void; onPaste: () => void; onSync: () => void; onReset: () => void; onExport: () => void; onDelete: () => void;
}) {
  const [kw, setKw] = useState('');
  return (
    <div className="info">
      <h2 className="info-title">{props.count} photos selected</h2>
      <div className="info-sec"><div className="lib-side-label">Rate all</div><Stars value={0} onChange={props.onRate} /></div>
      <div className="info-sec"><div className="lib-side-label">Flag all</div><FlagButtons value={undefined} onChange={props.onFlag} /></div>
      <div className="info-sec"><div className="lib-side-label">Label all</div><LabelButtons value={undefined} onChange={props.onLabel} /></div>
      <div className="info-sec"><div className="lib-side-label">Add keyword</div>
        <input className="input input-sm" value={kw} placeholder="keyword, then Enter" onChange={(e) => setKw(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && kw.trim()) { props.onKeyword(kw.trim().toLowerCase()); setKw(''); } }} />
      </div>
      <div className="info-sec"><div className="lib-side-label">Edit all</div>
        <label className="sr-only" htmlFor="batch-preset">Apply preset</label>
        <FieldSelect id="batch-preset" label="Apply preset" value="" onChange={(id) => { if (id) props.onPreset(id); }}
          options={[{ value: '', label: 'Apply a preset…' }, ...props.presets.map((preset) => ({ value: preset.id, label: preset.name }))]} />
        <div className="btn-col">
          <button type="button" className="btn btn-secondary btn-sm" onClick={props.onSync}><Icon name="copy" size={14} />Sync from highlighted photo</button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={!props.canPaste} onClick={props.onPaste}><Icon name="paste" size={14} />Paste copied settings</button>
          <button type="button" className="btn btn-quiet btn-sm" onClick={props.onReset}><Icon name="reset" size={14} />Reset edits</button>
        </div>
      </div>
      <div className="btn-col">
        <button type="button" className="btn btn-primary" onClick={props.onExport}><Icon name="zip" />Export {props.count} as ZIP</button>
        <button type="button" className="btn btn-quiet" onClick={props.onDelete}><Icon name="trash" />Remove</button>
      </div>
    </div>
  );
}

function CompareView({ items, survey, onOpen, onRate, onFlag, onGrid }: { onGrid: () => void; items: ProjectRecord[]; survey: boolean; onOpen: (id: string) => void; onRate: (id: string, r: number) => void; onFlag: (id: string, f: Flag) => void }) {
  if (items.length < (survey ? 1 : 2)) return <div className="lib-blank"><h1>{survey ? 'Choose photos to survey' : 'Choose two photos to compare'}</h1><p>Use Shift or Ctrl/Command in Grid to select multiple photos.</p><button type="button" className="btn btn-secondary" onClick={onGrid}>Back to Grid</button></div>;
  return (
    <div className={`compare ${survey ? 'is-survey' : ''}`} style={survey ? { gridTemplateColumns: `repeat(${Math.ceil(Math.sqrt(items.length))}, minmax(0, 1fr))` } : undefined}>
      {items.map((p) => (
        <figure key={p.id} className="compare-cell">
          {/* eslint-disable-next-line @next/next/no-img-element -- local data URL thumbnail */}
          {p.thumbnail && <img src={p.thumbnail} alt={p.name} onDoubleClick={() => onOpen(p.id)} />}
          <figcaption>
            <span className="tile-name">{p.name}</span>
            <Stars value={p.rating ?? 0} onChange={(r) => onRate(p.id, r)} />
            <FlagButtons value={p.flag} onChange={(f) => onFlag(p.id, f)} />
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

function EmptyLibrary({ onImport, onFolder, onSample }: { onImport: () => void; onFolder: () => void; onSample: (id: string) => void }) {
  return (
    <div className="lib-empty">
      <div className="lib-empty-inner">
        <div className="lib-import">
          <Upload size={23} aria-hidden="true" />
          <div><h1>Import photos</h1><p>Drop files anywhere in the Library, or browse to import photos and folders.</p></div>
          <div className="lib-import-actions">
            <button type="button" className="btn btn-primary" onClick={onImport}>Choose photos</button>
            <button type="button" className="btn btn-secondary" onClick={onFolder}>Choose folder</button>
          </div>
        </div>
        <div className="lib-samples">
          <header><h2><Images size={16} /> Sample photos</h2><Link href="/credits">Photo credits</Link></header>
          <p>Open a camera sample in Develop to try the editor.</p>
          <div className="lib-sample-grid">
            {SCENES.map((scene) => (
              <button key={scene.id} type="button" className="lib-sample" onClick={() => onSample(scene.id)}>
                <Image src={scene.src} alt="" width={360} height={240} sizes="(max-width: 640px) 40vw, 230px" />
                <strong>{scene.name}</strong><span>{scene.camera}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function useDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return ref;
}

function ConfirmDialog({ title, body, action, onConfirm, onClose }: { title: string; body: string; action: string; onConfirm: () => Promise<void>; onClose: () => void }) {
  const ref = useDialog();
  const cancel = useRef<HTMLButtonElement>(null);
  const working = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { cancel.current?.focus(); }, []);

  const confirm = async () => {
    if (working.current) return;
    working.current = true; setBusy(true); setError('');
    try {
      await onConfirm();
      ref.current?.close();
    } catch {
      setError('Removal could not be completed. Try again.');
    } finally {
      working.current = false; setBusy(false);
    }
  };

  return (
    <dialog ref={ref} className="dialog confirm-dialog" aria-labelledby="removal-title" aria-describedby="removal-description"
      onClose={onClose} onCancel={(event) => { if (working.current) event.preventDefault(); }}>
      <div className="dialog-body">
        <div className="confirm-copy">
          <div className="confirm-icon" aria-hidden="true"><Trash2 size={20} /></div>
          <div>
            <h2 id="removal-title">{title}</h2>
            <p id="removal-description">{body}</p>
            {error && <p className="confirm-error" role="alert">{error}</p>}
          </div>
        </div>
        <footer className="dialog-foot confirm-actions">
          <button ref={cancel} type="button" className="btn btn-secondary" disabled={busy} onClick={() => ref.current?.close()}>Cancel</button>
          <button type="button" className="btn btn-danger" disabled={busy} onClick={confirm}>{busy ? 'Removing…' : action}</button>
        </footer>
      </div>
    </dialog>
  );
}

function DuplicatesDialog({ items, onClose, onSelect, onReject }: { items: ProjectRecord[]; onClose: () => void; onSelect: (ids: string[]) => void; onReject: (ids: string[]) => void }) {
  const ref = useDialog();
  const [threshold, setThreshold] = useState(6);
  const groups = useMemo(() => groupDuplicates(items, threshold), [items, threshold]);
  const rejectExtras = (g: ProjectRecord[]) => {
    const best = [...g].sort((a, b) => (b.sharpness ?? 0) - (a.sharpness ?? 0))[0];
    onReject(g.filter((x) => x.id !== best.id).map((x) => x.id));
  };
  return (
    <dialog ref={ref} className="dialog dialog-wide" onClose={onClose}>
      <div className="dialog-body">
        <header className="dialog-head"><h2>Duplicates and near-duplicates</h2><button type="button" className="icon-btn" aria-label="Close" onClick={() => ref.current?.close()}><Icon name="x" /></button></header>
        <p className="muted">Matched by a perceptual hash of the picture itself, not file names, so resized or lightly edited copies are found too.</p>
        <RangeField label="Match strictness" min={0} max={14} value={14 - threshold} onChange={(value) => setThreshold(14 - value)} />
        {!groups.length && <p>No duplicates found among {items.length} photos.</p>}
        <div className="dup-groups">
          {groups.map((g, i) => (
            <div key={i} className="dup-group">
              <div className="dup-row">
                {g.map((p) => (
                  <figure key={p.id}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- local data URL thumbnail */}
                    {p.thumbnail && <img src={p.thumbnail} alt={p.name} />}
                    <figcaption className="mono">{p.name}<br />sharpness {Math.round(p.sharpness ?? 0)}</figcaption>
                  </figure>
                ))}
              </div>
              <div className="btn-row">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => { onSelect(g.map((x) => x.id)); ref.current?.close(); }}>Select group</button>
                <button type="button" className="btn btn-quiet btn-sm" onClick={() => rejectExtras(g)}>Reject all but the sharpest</button>
              </div>
            </div>
          ))}
        </div>
        {groups.length > 1 && <footer className="dialog-foot"><button type="button" className="btn btn-primary" onClick={() => { groups.forEach(rejectExtras); toast('Rejected the softer copies'); ref.current?.close(); }}>Reject extras in every group</button></footer>}
      </div>
    </dialog>
  );
}

function CullDialog({ items, onClose, onReject }: { items: ProjectRecord[]; onClose: () => void; onReject: (ids: string[]) => void }) {
  const ref = useDialog();
  const [pct, setPct] = useState(35);
  const scored = items.filter((p) => p.sharpness !== undefined);
  const median = useMemo(() => { const s = scored.map((p) => p.sharpness!).sort((a, b) => a - b); return s[Math.floor(s.length / 2)] ?? 0; }, [scored]);
  const soft = scored.filter((p) => p.sharpness! < (median * pct) / 100);
  return (
    <dialog ref={ref} className="dialog" onClose={onClose}>
      <div className="dialog-body">
        <header className="dialog-head"><h2>Cull blurry shots</h2><button type="button" className="icon-btn" aria-label="Close" onClick={() => ref.current?.close()}><Icon name="x" /></button></header>
        <p className="muted">Each photo was scored for focus when imported (variance of the Laplacian). Shots well below the set’s median are likely soft or shaken.</p>
        <RangeField label="Reject below this share of median sharpness" min={10} max={80} value={pct} onChange={setPct} suffix="%" />
        <div className="dup-row">
          {soft.slice(0, 12).map((p) => (
            <figure key={p.id}>
              {/* eslint-disable-next-line @next/next/no-img-element -- local data URL thumbnail */}
              {p.thumbnail && <img src={p.thumbnail} alt={p.name} />}
              <figcaption className="mono">{Math.round(p.sharpness ?? 0)}</figcaption>
            </figure>
          ))}
        </div>
        <footer className="dialog-foot">
          <button type="button" className="btn btn-secondary" onClick={() => ref.current?.close()}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={!soft.length} onClick={() => { onReject(soft.map((p) => p.id)); toast(`Rejected ${soft.length} soft shot${soft.length > 1 ? 's' : ''}`); ref.current?.close(); }}>Reject {soft.length}</button>
        </footer>
      </div>
    </dialog>
  );
}
