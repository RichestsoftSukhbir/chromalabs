'use client';

import { CheckField } from '@/components/ui/CheckField';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/ui/Icon';
import { toast } from '@/components/ui/Toast';
import { Studio } from '@/components/editor/Studio';
import { useEditor } from '@/store/editor';
import { useProgress } from '@/store/library';
import { getUnit, XP, type AssignmentCheck } from '@/content/course';
import { openProject, saveProjectNow } from '@/lib/editor-actions';
import { chroma, imageStats, srgbToLab } from '@/lib/color/metrics';
import { changedKeys, defaultRecipe, type Recipe } from '@/lib/recipe/recipe';
import { updateProject, getProject } from '@/lib/storage';

type Result = { pass: boolean; note?: string };

/** Checks an assignment against the learner's own render; no reference image is involved. */
function useChecks(checks: AssignmentCheck[]) {
  const [results, setResults] = useState<Result[]>([]);
  const [neutral, setNeutral] = useState<number[] | null>(null);

  const run = useCallback(() => {
    const s = useEditor.getState();
    if (!s.engine || !s.image) return;
    const e = s.engine;
    // grey areas are found once, on the unedited photo
    let idx = neutral;
    if (!idx) {
      e.setRecipe({ ...defaultRecipe(), crop: s.recipe.crop, straighten: s.recipe.straighten });
      const base = e.renderSmall(240).px;
      idx = [];
      for (let i = 0; i < base.length; i += 4) {
        const lab = srgbToLab(base[i], base[i + 1], base[i + 2]);
        if (lab[0] > 25 && lab[0] < 92 && chroma(lab) < 8) idx.push(i);
      }
      setNeutral(idx);
    }
    e.setRecipe(s.recipe);
    const { px } = e.renderSmall(240);
    s.redraw();
    const stats = imageStats(px);
    const changed = changedKeys(s.recipe);
    setResults(checks.map((c): Result => {
      switch (c.kind) {
        case 'changed': {
          const hits = c.keys.filter((k) => changed.includes(k)).length;
          return { pass: hits >= (c.min ?? 1), note: c.min ? `${hits} of ${c.min}` : undefined };
        }
        case 'clip': return { pass: stats.clipWhite <= c.maxHi && stats.clipLo <= c.maxLo, note: `white ${(stats.clipWhite * 100).toFixed(1)}% · black ${(stats.clipLo * 100).toFixed(1)}%` };
        case 'spread': { const sp = stats.p95L - stats.p5L; return { pass: sp >= c.min, note: `range ${sp.toFixed(0)} L*` }; }
        case 'neutral': {
          if (!idx || idx.length < (px.length / 4) * 0.005) return { pass: true, note: 'no grey areas found, skipped' };
          let sum = 0;
          for (const i of idx) sum += chroma(srgbToLab(px[i], px[i + 1], px[i + 2]));
          const m = sum / idx.length;
          return { pass: m <= c.max, note: `chroma ${m.toFixed(1)}` };
        }
        case 'masks': return { pass: s.recipe.masks.some((m: Recipe['masks'][number]) => Object.values(m.adjust).some((v) => v !== 0)) };
        case 'self': return { pass: false };
      }
    }));
  }, [checks, neutral]);

  return { results, run };
}

export function AssignmentRunner({ unitId, projectId }: { unitId: string; projectId: string }) {
  const unit = getUnit(unitId)!;
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [ticks, setTicks] = useState<Record<number, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const { results, run } = useChecks(unit.assignment.checks);

  useEffect(() => {
    let cancelled = false;
    useEditor.getState().setRestriction(null);
    (async () => {
      for (let i = 0; i < 50 && !useEditor.getState().engine; i++) await new Promise((r) => setTimeout(r, 20));
      const ok = await openProject(projectId);
      if (cancelled) return;
      if (!ok) setFailed(true); else setReady(true);
    })();
    return () => { cancelled = true; };
  }, [projectId]);

  useEffect(() => {
    if (!ready) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const tick = () => { clearTimeout(t); t = setTimeout(run, 300); };
    tick();
    const unsub = useEditor.subscribe((s, p) => { if (s.history !== p.history) tick(); });
    return () => { unsub(); clearTimeout(t); };
  }, [ready, run]);

  const checks = unit.assignment.checks;
  const passed = checks.map((c, i) => (c.kind === 'self' ? !!ticks[i] : !!results[i]?.pass));
  const allPass = passed.every(Boolean);

  const submit = async () => {
    await saveProjectNow();
    const p = await getProject(projectId);
    if (p) await updateProject(projectId, { keywords: [...new Set([...(p.keywords ?? []), 'assignment', unit.id])] });
    const fresh = useProgress.getState().completeStep(`${unit.id}:assignment`, XP.assignment);
    setSubmitted(true);
    toast(fresh ? `+${XP.assignment} XP · assignment complete` : 'Assignment saved');
  };

  const task = (
    <div className="task">
      <div className="task-kicker"><span>Assignment</span><span>·</span><span>{unit.title}</span></div>
      <h2>{unit.assignment.brief}</h2>
      <ul className="task-goals" aria-label="Checklist">
        {checks.map((c, i) => (
          <li key={c.label} className={passed[i] ? 'is-met' : ''}>
            {c.kind === 'self' ? (
              <CheckField label={c.label} checked={!!ticks[i]} onChange={(checked) => setTicks({ ...ticks, [i]: checked })} />
            ) : (
              <>{passed[i] ? <Icon name="check" size={14} /> : <Icon name="circle" size={14} />}<span>{c.label}{results[i]?.note && <span className="muted mono"> · {results[i].note}</span>}</span></>
            )}
          </li>
        ))}
      </ul>
      {unit.assignment.tips.map((t) => <p key={t} className="task-hint">{t}</p>)}
      <div className="task-actions">
        <button type="button" className="btn btn-primary btn-sm" disabled={!allPass || !ready} onClick={submit}>{submitted ? 'Submitted' : 'Submit assignment'}</button>
        <Link href={`/learn/${unit.id}?step=assignment`} className="btn btn-quiet btn-sm">Back to the unit</Link>
      </div>
      {submitted && (
        <div className="task-result is-pass" role="status">
          <div className="task-score"><strong>Done</strong><span>saved to your library</span></div>
          <Link href="/learn" className="btn btn-secondary btn-sm wrap-btn">Back to the Academy path<Icon name="arrowRight" size={14} /></Link>
        </div>
      )}
    </div>
  );

  return (
    <Studio
      mode="guided"
      autosave
      libraryTabs={['presets', 'history', 'recipe']}
      title={<Link href={`/learn/${unit.id}`} className="crumb"><Icon name="arrowLeft" size={14} /><span>Academy</span><span className="crumb-sep">/</span><span className="crumb-title">{unit.title} · assignment</span></Link>}
      task={task}
      empty={<div className="empty"><div className="empty-card">
        {failed ? <><h1>That photo could not be opened</h1><div className="empty-actions"><button type="button" className="btn btn-primary btn-lg" onClick={() => router.push(`/learn/${unit.id}?step=assignment`)}>Choose another</button></div></> : <p className="muted">Opening your photo</p>}
      </div></div>}
    />
  );
}
