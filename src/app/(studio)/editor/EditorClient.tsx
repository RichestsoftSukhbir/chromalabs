'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { ReferenceRequest } from '@/components/editor/ReferenceMatch';
import { Studio } from '@/components/editor/Studio';
import { LibraryView } from '@/components/library/LibraryView';
import { useEditor } from '@/store/editor';
import { openFile, openProject, openScene } from '@/lib/editor-actions';
import { PREMIUM_PRESETS, STARTER_PRESETS } from '@/lib/recipe/presets';
import { useLibrary } from '@/store/library';

/**
 * /editor                → Library (grid of every photo)
 * /editor?project=<id>   → Develop that photo
 * /editor?scene=<id>     → add a sample photo to the library and develop it
 * &preset=<id>           → apply a preset after opening
 */
export function EditorClient() {
  const params = useSearchParams();
  const router = useRouter();
  const project = params.get('project');
  const scene = params.get('scene');
  const preset = params.get('preset');
  const [failed, setFailed] = useState(false);
  const [pendingReference, setPendingReference] = useState<(ReferenceRequest & { projectId: string }) | null>(null);

  useEffect(() => {
    let cancelled = false;
    const s = useEditor.getState();
    s.setRestriction(null);
    (async () => {
      if (scene) {
        const id = await openScene(scene);
        if (id && !cancelled) router.replace(`/editor?project=${id}${preset ? `&preset=${preset}` : ''}`);
        return;
      }
      if (!project) { s.clearImage(); return; }
      if (s.projectId !== project && !(await openProject(project))) { if (!cancelled) setFailed(true); return; }
      if (preset && !cancelled) {
        const premium = await fetch('/api/razorpay/access', { cache: 'no-store' }).then((response) => response.json() as Promise<{ active?: boolean }>).then((result) => !!result.active).catch(() => false);
        const p = [...STARTER_PRESETS, ...(premium ? PREMIUM_PRESETS : []), ...useLibrary.getState().presets].find((x) => x.id === preset);
        if (p) useEditor.getState().applyPreset(p.name, p.recipe);
        router.replace(p ? `/editor?project=${project}` : '/pricing');
      }
    })();
    return () => { cancelled = true; };
  }, [project, scene, preset, router]);

  if (!project && !scene) return <LibraryView onOpenMatched={async (original, file) => {
    const projectId = await openFile(original);
    if (!projectId) return false;
    const pair: ReferenceRequest & { projectId: string } = {
      file,
      projectId,
      consume: () => setPendingReference((current) => current === pair ? null : current),
    };
    setPendingReference(pair);
    useEditor.getState().setTool('none');
    useEditor.getState().setSheet('adjust');
    router.push(`/editor?project=${projectId}`);
    return true;
  }} />;

  return (
    <Studio
      reference={pendingReference?.projectId === project ? pendingReference : undefined}
      onOpenFile={async (file) => { const id = await openFile(file); if (id) router.push(`/editor?project=${id}`); }}
      onSelectProject={(id) => router.push(`/editor?project=${id}`)}
      empty={
        <div className="empty"><div className="empty-card">
          {failed ? <>
            <h1>This photo could not be opened</h1>
            <p>It may have been removed from the library or its original file is missing.</p>
            <div className="empty-actions"><button type="button" className="btn btn-primary btn-lg" onClick={() => router.push('/editor')}>Back to the library</button></div>
          </> : <p className="muted">Opening photo</p>}
        </div></div>
      }
    />
  );
}
