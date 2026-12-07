'use client';

import { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { FieldSelect } from '@/components/ui/FieldSelect';
import { buildSmartGrade, SMART_GRADE_INTENTS, SMART_GRADE_LABELS, type SmartGradeIntent, type SmartGradeResult } from '@/lib/smart-grade';
import { useEditor } from '@/store/editor';

function stopPreview(ref: { current: ReturnType<typeof useEditor.getState>['recipe'] | null }) {
  const editor = useEditor.getState();
  if (ref.current && editor.preview === ref.current) editor.setPreview(null);
  ref.current = null;
}

export function SmartGrade() {
  const source = useEditor((state) => state.source);
  const engine = useEditor((state) => state.engine);
  const recipe = useEditor((state) => state.recipe);
  const preview = useEditor((state) => state.preview);
  const [access, setAccess] = useState<'checking' | 'locked' | 'ready'>('checking');
  const [intent, setIntent] = useState<SmartGradeIntent>('natural');
  const [intensity, setIntensity] = useState(100);
  const [result, setResult] = useState<SmartGradeResult | null>(null);
  const [message, setMessage] = useState('');
  const ownedPreview = useRef<ReturnType<typeof useEditor.getState>['recipe'] | null>(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/billing/smart-grade', { cache: 'no-store' }).then((response) => {
      if (alive) setAccess(response.ok ? 'ready' : 'locked');
    }).catch(() => { if (alive) setAccess('locked'); });
    return () => { alive = false; stopPreview(ownedPreview); };
  }, [source]);

  if (!source) return null;
  if (access === 'checking') return <section className="edit-coach" aria-label="Smart grade"><p>Checking Smart Grade access…</p></section>;
  if (access === 'locked') return (
    <section className="edit-coach" aria-label="Smart grade">
      <header className="edit-coach-head"><h2><Sparkles size={15} aria-hidden />Smart Grade <span className="mono text-xs">PRO</span></h2></header>
      <p>Adaptive local color correction, intent-based looks, and highlight protection. Your photo never leaves this device.</p>
      <Link className="btn btn-secondary btn-sm self-start" href="/pricing">Unlock Smart Grade</Link>
    </section>
  );

  function analyze() {
    stopPreview(ownedPreview);
    const editor = useEditor.getState();
    if (!editor.source || !editor.engine || editor.engine.isLost) { setMessage('The photo preview is still loading. Try again when it is visible.'); return; }
    try {
      editor.engine.setRecipe(editor.recipe);
      const { px, w, h } = editor.engine.renderSmall(256);
      const next = buildSmartGrade({ data: px, width: w, height: h }, editor.recipe, intent, intensity);
      setResult(next);
      setMessage('');
    } catch { setResult(null); setMessage('Could not analyze this preview.'); }
    finally { editor.engine.setRecipe(editor.preview ?? editor.recipe); editor.redraw(); }
  }

  function apply() {
    if (!result) return;
    stopPreview(ownedPreview);
    useEditor.getState().replace(result.recipe, `Smart Grade · ${SMART_GRADE_LABELS[intent]}`);
    setMessage('Smart Grade applied. You can undo it in History.');
  }

  function previewResult() {
    if (!result) return;
    const editor = useEditor.getState();
    if (editor.preview === result.recipe) { stopPreview(ownedPreview); return; }
    stopPreview(ownedPreview);
    ownedPreview.current = result.recipe;
    editor.setPreview(result.recipe);
  }

  return (
    <section className="edit-coach" aria-label="Smart grade">
      <header className="edit-coach-head"><h2><Sparkles size={15} aria-hidden />Smart Grade <span className="mono text-xs">PRO</span></h2><Button type="button" variant="outline" size="sm" disabled={!engine} onClick={analyze}>{result ? 'Reanalyze' : 'Analyze photo'}</Button></header>
      <p>Local adaptive correction plus a controlled creative intent. Preview every change before applying it.</p>
      <div className="row-select">
        <FieldSelect id="smart-grade-intent" label="Intent" value={intent} options={SMART_GRADE_INTENTS.map((value) => ({ value, label: SMART_GRADE_LABELS[value] }))} onChange={(value) => { setIntent(value as SmartGradeIntent); setResult(null); }} />
        <label className="field-label" htmlFor="smart-grade-intensity">Intensity <span className="mono">{intensity}%</span></label>
        <input id="smart-grade-intensity" type="range" min="25" max="150" step="5" value={intensity} onChange={(event) => { setIntensity(Number(event.target.value)); setResult(null); }} />
      </div>
      {result && <>
        <p className="hint" role="status">Confidence {result.confidence}% · {SMART_GRADE_LABELS[result.intent]}</p>
        <ul className="edit-coach-results">{result.findings.map((finding) => <li key={finding}><p>{finding}</p></li>)}</ul>
        <div className="edit-coach-actions"><Button type="button" size="sm" variant="outline" aria-pressed={preview === result.recipe} onClick={previewResult}>{preview === result.recipe ? 'End preview' : 'Preview'}</Button><Button type="button" size="sm" onClick={apply}>Apply grade</Button></div>
      </>}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
