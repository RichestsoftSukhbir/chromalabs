'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Icon } from '@/components/ui/Icon';
import { XP } from '@/content/course';
import { Studio } from '@/components/editor/Studio';
import { toast } from '@/components/ui/Toast';
import { RecipeList } from '@/components/editor/LibraryPanel';
import { useEditor } from '@/store/editor';
import { useProgress } from '@/store/library';
import { getActivity, EXERCISES, type Activity } from '@/content/activities';
import { evaluate, measure, prepareActivity, type Evaluation, type Prepared } from '@/lib/evaluate';
import { defaultRecipe, normalize } from '@/lib/recipe/recipe';
import { getScene } from '@/lib/scenes';


export function ActivityRunner({ id, unitId }: { id: string; unitId?: string }) {
  const activity = getActivity(id)!;
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showRef, setShowRef] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const s = useEditor.getState();
    s.setRestriction(activity.restriction);
    s.setSheet('task');
    // wait for the viewport to create its engine, then load the starting image
    const start = async () => {
      for (let i = 0; i < 50 && !useEditor.getState().engine; i++) await new Promise((r) => setTimeout(r, 20));
      try {
        const p = await prepareActivity(activity);
        if (cancelled) return;
        const scene = getScene(activity.scene)!;
        if (process.env.NODE_ENV !== 'production') Object.assign((window as unknown as { __chromalab: object }).__chromalab ?? {}, { activity });
        useEditor.getState().setImage(p.start, { name: activity.title, width: p.start.width, height: p.start.height, origW: p.start.width, origH: p.start.height, kind: 'exercise', sceneId: scene.id }, { projectId: null });
        setPrepared(p);
      } catch (e) {
        console.error(e);
        if (!cancelled) setError('This activity could not be prepared on this device');
      }
    };
    start();
    return () => {
      cancelled = true;
      useEditor.getState().setRestriction(null);
      useEditor.getState().clearImage();
    };
  }, [activity]);

  const backHref = unitId ? `/learn/${unitId}?step=practice` : activity.kind === 'lesson' ? '/learn' : '/practice';
  return (
    <Studio
      mode="guided"
      title={<Link href={backHref} className="crumb"><Icon name="arrowLeft" size={14} /><span>{unitId ? 'Unit' : activity.kind === 'lesson' ? 'Academy' : 'Practice'}</span><span className="crumb-sep">/</span><span className="crumb-title">{activity.title}</span></Link>}
      task={<TaskCard activity={activity} unitId={unitId} prepared={prepared} error={error} showRef={showRef} setShowRef={setShowRef} />}
      empty={<div className="empty"><p className="muted">{error ?? 'Preparing the exercise'}</p></div>}
      actions={prepared && activity.showReference ? (
        <button type="button" className="btn btn-quiet hide-sm" aria-pressed={showRef}
          onPointerDown={() => setShowRef(true)} onPointerUp={() => setShowRef(false)} onPointerLeave={() => setShowRef(false)}
          onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setShowRef(true); } }} onKeyUp={() => setShowRef(false)}>
          <Icon name="eye" />Hold for reference
        </button>
      ) : null}
    />
  );
}

function TaskCard({ activity, unitId, prepared, error, showRef, setShowRef }: { activity: Activity; unitId?: string; prepared: Prepared | null; error: string | null; showRef: boolean; setShowRef: (v: boolean) => void }) {
  const [live, setLive] = useState<Evaluation | null>(null);
  const [submitted, setSubmitted] = useState<Evaluation | null>(null);
  const [hints, setHints] = useState(0);
  const progress = useProgress((s) => s.activities[activity.id]);

  const run = useCallback(() => {
    const s = useEditor.getState();
    if (!prepared || !s.engine || !s.image) return null;
    try {
      const m = measure(s.engine, s.recipe, prepared);
      s.redraw();
      return evaluate(activity, m);
    } catch (e) { console.error(e); return null; }
  }, [activity, prepared]);

  // live goal checking after each committed change
  useEffect(() => {
    if (!prepared) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const tick = () => { clearTimeout(t); t = setTimeout(() => setLive(run()), 250); };
    tick();
    const unsub = useEditor.subscribe((s, p) => { if (s.history !== p.history) { tick(); setSubmitted(null); } });
    return () => { unsub(); clearTimeout(t); };
  }, [prepared, run]);

  // hold-for-reference overlay
  useEffect(() => {
    if (!prepared) return;
    const stage = document.querySelector('.stage');
    if (!stage) return;
    let img = stage.querySelector<HTMLImageElement>('.ref-overlay');
    if (showRef) {
      if (!img) { img = document.createElement('img'); img.className = 'ref-overlay'; img.alt = 'Reference'; stage.append(img); }
      img.src = prepared.reference.url;
    } else img?.remove();
  }, [showRef, prepared]);
  useEffect(() => () => { document.querySelector('.ref-overlay')?.remove(); }, []);

  const submit = () => {
    const ev = run();
    if (!ev) return;
    setSubmitted(ev);
    const before = useProgress.getState().activities[activity.id]?.completed;
    useProgress.getState().record(activity.id, { score: ev.score, passed: ev.passed, at: Date.now(), deltaE: +ev.measures.deltaE.mean.toFixed(2) });
    if (ev.passed && !before) { useProgress.getState().addXp(XP.practice); toast(`+${XP.practice} XP · practice passed`); }
  };

  const next = activity.kind === 'exercise' ? EXERCISES[EXERCISES.findIndex((e) => e.id === activity.id) + 1] : undefined;
  const shown = submitted ?? live;

  return (
    <div className="task">
      <div className="task-kicker">
        <span>{activity.kind === 'lesson' ? `Level ${activity.level} lesson` : 'Practice'}</span>
        <span>·</span><span>{activity.minutes} min</span>
        {progress?.completed && <><span>·</span><span className="task-done"><Icon name="check" size={14} /> Completed</span></>}
      </div>
      <h2>{activity.title}</h2>

      <p className="task-brief">{activity.instructions}</p>
      {unitId && <p className="task-how">Use the Develop controls to edit. On a small screen, tap Edit to adjust and Task to check your work.</p>}

      {activity.showReference && prepared && (
        <figure className="ref">
          <div className="ref-label"><span>Reference</span><button type="button" className="link-btn" onPointerDown={() => setShowRef(true)} onPointerUp={() => setShowRef(false)} onPointerLeave={() => setShowRef(false)}>Hold to view large</button></div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="ref-thumb" src={prepared.reference.url} alt={`Reference for ${activity.title}`} />
        </figure>
      )}

      <ul className="task-goals" aria-label="Goals">
        {activity.goals.map((g, i) => {
          const met = !!shown?.met[i];
          return <li key={g.label} className={met ? 'is-met' : ''}>{met ? <Icon name="check" size={14} /> : <Icon name="circle" size={14} />}<span>{g.label}<span className="sr-only">{met ? ', met' : ', not met yet'}</span></span></li>;
        })}
      </ul>
      {live && <p className="task-live mono">ΔE {live.measures.deltaE.mean.toFixed(1)} from the reference</p>}

      {hints > 0 && activity.hints.slice(0, hints).map((h, i) => <p key={i} className="task-hint">{h}</p>)}

      <div className="task-actions">
        <button type="button" className="btn btn-primary btn-sm" disabled={!prepared || !!error} onClick={submit}>Check my edit</button>
        {hints < activity.hints.length && (
          <button type="button" className="btn btn-secondary btn-sm" disabled={!prepared} onClick={() => { setHints(hints + 1); useProgress.getState().useHint(activity.id); }}><Icon name="lightbulb" size={14} />Hint</button>
        )}
        <button type="button" className="btn btn-quiet btn-sm" disabled={!prepared} onClick={() => { useEditor.getState().replace(defaultRecipe(), 'Start over'); setSubmitted(null); }}><Icon name="reset" size={14} />Start over</button>
      </div>

      {submitted && (
        <div className={`task-result ${submitted.passed ? 'is-pass' : ''}`} role="status">
          <div className="task-score"><strong>{submitted.score}</strong><span>{submitted.passed ? 'Passed' : 'Not yet'}{progress ? ` · best ${progress.best}` : ''}</span></div>
          <dl className="task-metrics">
            <dt>Mean ΔE2000</dt><dd>{submitted.measures.deltaE.mean.toFixed(2)}</dd>
            <dt>95th percentile ΔE</dt><dd>{submitted.measures.deltaE.p95.toFixed(2)}</dd>
            <dt>Average brightness</dt><dd>L* {submitted.measures.stats.meanL.toFixed(1)} / {submitted.measures.targetStats.meanL.toFixed(1)}</dd>
            <dt>Clipped white · black</dt><dd>{(submitted.measures.stats.clipHi * 100).toFixed(1)}% · {(submitted.measures.stats.clipLo * 100).toFixed(1)}%</dd>
            {prepared && prepared.neutral.length > 0 && <><dt>Grey area chroma</dt><dd>{submitted.measures.neutralChroma.toFixed(1)}</dd></>}
          </dl>
          <p className="muted" style={{ fontSize: 12 }}>{submitted.passed ? 'Every goal is met. Compare your recipe with the reference below.' : 'Some goals are still open. The ticks above update as you edit.'}</p>
          <Accordion className="solution">
            <AccordionItem value="reference">
              <AccordionTrigger>Reference recipe</AccordionTrigger>
              <AccordionContent><RecipeList recipe={normalize(activity.solution)} empty="The reference is the untouched scene" /></AccordionContent>
            </AccordionItem>
          </Accordion>
          {submitted.passed && unitId && (
            <Link className="btn btn-primary btn-sm wrap-btn" href={`/learn/${unitId}?step=assignment`}>Continue to the assignment<Icon name="arrowRight" size={14} /></Link>
          )}
          {submitted.passed && !unitId && next && (
            <Link className="btn btn-secondary btn-sm wrap-btn" href={`/practice/${next.id}`}>Next: {next.title}<Icon name="arrowRight" size={14} /></Link>
          )}
        </div>
      )}
    </div>
  );
}
