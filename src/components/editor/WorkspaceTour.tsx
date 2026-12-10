'use client';

import './tour.css';
import { ArrowLeft, ArrowRight, CircleHelp, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { Hint } from '@/components/ui/Hint';
import { Progress } from '@/components/ui/progress';

const tours = {
  library: [
    { title: 'Bring in a photo', target: 'import', text: 'Import your photos from the toolbar, or select a sample photo to try Develop.' },
    { title: 'Find and compare photos', target: 'filters', text: 'Filter by rating or flag. Use Grid for browsing, Compare for two photos, and Survey for a selection.' },
    { title: 'Review and develop', target: 'metadata', text: 'Select a photo to see its metadata, rate or flag it, and open it in Develop.' },
  ],
  develop: [
    { title: 'Start with light', target: 'adjust', mobile: 'dock', text: 'Use Light and color to adjust exposure, white balance, and contrast. On a phone, tap Edit in the bottom bar.' },
    { title: 'Check the original', target: 'compare', text: 'Use Before and after to cycle through a split view, side-by-side views, and your edited photo.' },
    { title: 'Revisit an edit', target: 'history', mobile: 'dock', text: 'Use History to revisit an adjustment. Save a named Version to keep a look you may want to return to.' },
    { title: 'Take your photo with you', target: 'export', text: 'Export a finished copy when you’re ready. Choose its size and file format in the Export panel.' },
  ],
} as const;

type Workspace = keyof typeof tours;
const seen = new Set<Workspace>();

function hasSeen(workspace: Workspace) {
  try { return seen.has(workspace) || localStorage.getItem(`chromalab.tour.${workspace}`) === 'done'; }
  catch { return seen.has(workspace); }
}

export function WorkspaceTour({ workspace, ready = true }: { workspace: Workspace; ready?: boolean }) {
  const [step, setStep] = useState<number | null>(null);
  const [target, setTarget] = useState<{ x: number; y: number; width: number; height: number; edge: 'top' | 'bottom' } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const anchor = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const steps = tours[workspace];
  const active = step === null ? null : steps[step];
  const open = active !== null;

  useEffect(() => {
    if (!ready || hasSeen(workspace)) return;
    const timer = window.setTimeout(() => {
      if (!document.querySelector('dialog[open], [data-app-modal]')) setStep(0);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [ready, workspace]);

  useEffect(() => {
    if (!open) return;
    const modal = dialog.current;
    if (modal && !modal.open) modal.showModal();
    next.current?.focus({ preventScroll: true });
    return () => { if (modal?.open) modal.close(); };
  }, [open]);

  useEffect(() => {
    if (!active) return;
    const root = anchor.current?.closest('.studio, .library');
    let observer: ResizeObserver | undefined;
    const update = () => {
      const query = window.matchMedia('(max-width: 860px)').matches && 'mobile' in active ? active.mobile : active.target;
      const element = root?.querySelector<HTMLElement>(`[data-tour="${query}"]`);
      const rect = element?.getBoundingClientRect();
      if (!element || !rect?.width || !rect.height || getComputedStyle(element).visibility === 'hidden') {
        setTarget(null);
        return;
      }
      const x = Math.max(3, rect.left - 4);
      const y = Math.max(3, rect.top - 4);
      const width = Math.min(window.innerWidth - 3, rect.right + 4) - x;
      const height = Math.min(window.innerHeight - 3, rect.bottom + 4) - y;
      setTarget(width > 0 && height > 0 ? { x, y, width, height, edge: y + height / 2 > window.innerHeight / 2 ? 'bottom' : 'top' } : null);
    };
    const frame = requestAnimationFrame(update);
    if (root) { observer = new ResizeObserver(update); observer.observe(root); }
    window.addEventListener('resize', update);
    return () => { cancelAnimationFrame(frame); observer?.disconnect(); window.removeEventListener('resize', update); };
  }, [active]);

  const finish = () => {
    seen.add(workspace);
    try { localStorage.setItem(`chromalab.tour.${workspace}`, 'done'); } catch { /* Storage can be disabled. */ }
    dialog.current?.close();
    setStep(null);
  };
  const last = step === steps.length - 1;
  const style = target ? {
    '--tour-x': `${target.x}px`, '--tour-y': `${target.y}px`,
    '--tour-width': `${target.width}px`, '--tour-height': `${target.height}px`,
  } as CSSProperties : undefined;

  return (
    <>
      <Hint text="Walkthrough"><button ref={anchor} type="button" className="icon-btn tour-trigger" aria-label={`Replay ${workspace} walkthrough`} onClick={() => setStep(0)}><CircleHelp size={17} /></button></Hint>
      {active && step !== null && (
        <dialog ref={dialog} className="workspace-tour" aria-labelledby={titleId} aria-describedby={descriptionId}
          data-anchor={target?.edge}
          onCancel={(event) => { event.preventDefault(); finish(); }}>
          <div className="tour-scrim" aria-hidden="true">{target && <div className="tour-highlight" style={style} />}</div>
          <section className="tour-card">
            <div className="tour-card-head">
              <span>{workspace === 'library' ? 'Library' : 'Develop'} · {step + 1} of {steps.length}</span>
              <button type="button" className="icon-btn" onClick={finish} aria-label="Skip walkthrough"><X size={17} /></button>
            </div>
            <Progress value={step + 1} max={steps.length} aria-label="Walkthrough progress" />
            <div className="tour-copy" key={active.target}>
              <h2 id={titleId}>{active.title}</h2>
              <p id={descriptionId} aria-live="polite">{active.text}</p>
            </div>
            <div className="tour-actions">
              {step > 0 ? <button type="button" className="btn btn-secondary" onClick={() => setStep(step - 1)}><ArrowLeft size={14} /> Back</button>
                : <button type="button" className="btn btn-quiet" onClick={finish}>Skip</button>}
              <button ref={next} type="button" className="btn btn-primary" onClick={last ? finish : () => setStep(step + 1)}>{last ? 'Finish' : 'Next'}{!last && <ArrowRight size={14} />}</button>
            </div>
          </section>
        </dialog>
      )}
    </>
  );
}
