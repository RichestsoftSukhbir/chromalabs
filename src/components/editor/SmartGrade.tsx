'use client';

import { useEffect, useRef, useState } from 'react';
import { BookmarkPlus, Check, ChevronDown, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { AppModal } from '@/components/ui/AppModal';
import { FieldSelect } from '@/components/ui/FieldSelect';
import { RangeField } from '@/components/ui/RangeField';
import { toast } from '@/components/ui/Toast';
import type { Pixels } from '@/lib/analysis';
import { recipesEqual, type Recipe } from '@/lib/recipe/recipe';
import { buildSmartGrade, smartGradeLookPreset, SMART_GRADE_INTENTS, SMART_GRADE_LABELS, SMART_GRADE_MIX, type SmartGradeIntent, type SmartGradeMix, type SmartGradeResult } from '@/lib/smart-grade';
import { newId } from '@/lib/storage';
import { useEditor, type SourceInfo } from '@/store/editor';
import { useLibrary } from '@/store/library';

const looks = SMART_GRADE_INTENTS.map((value) => ({ value, label: SMART_GRADE_LABELS[value] }));
const mixControls = [
  { key: 'tone', label: 'Auto tone' },
  { key: 'color', label: 'Auto color' },
  { key: 'look', label: 'Creative look' },
] as const;

type Analysis = { source: SourceInfo; base: Recipe; pixels: Pixels; result: SmartGradeResult };

function stopPreview(ref: { current: Recipe | null }) {
  const editor = useEditor.getState();
  if (ref.current && editor.preview === ref.current) editor.setPreview(null);
  ref.current = null;
}

export function SmartGrade() {
  const source = useEditor((state) => state.source);
  const engine = useEditor((state) => state.engine);
  const recipe = useEditor((state) => state.recipe);
  const preview = useEditor((state) => state.preview);
  const [access, setAccess] = useState<'checking' | 'locked' | 'unavailable' | 'ready'>('checking');
  const [accessAttempt, setAccessAttempt] = useState(0);
  const [intent, setIntent] = useState<SmartGradeIntent>('natural');
  const [intensity, setIntensity] = useState(100);
  const [mix, setMix] = useState<SmartGradeMix>(SMART_GRADE_MIX);
  const [presetName, setPresetName] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [appliedRecipe, setAppliedRecipe] = useState<Recipe | null>(null);
  const [error, setError] = useState('');
  const ownedPreview = useRef<Recipe | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/billing/smart-grade', { cache: 'no-store', signal: controller.signal }).then((response) => {
      if (controller.signal.aborted) return;
      setAccess(response.ok ? 'ready' : response.status === 403 ? 'locked' : 'unavailable');
    }).catch(() => { if (!controller.signal.aborted) setAccess('unavailable'); });
    return () => controller.abort();
  }, [accessAttempt]);

  useEffect(() => {
    const ref = ownedPreview;
    return () => stopPreview(ref);
  }, [source, recipe]);

  if (!source) return null;
  const current = analysis?.source === source && analysis.base === recipe ? analysis : null;
  const result = current?.result;
  const canApply = !!result?.confidence && !recipesEqual(recipe, result.recipe);
  const showing = canApply && preview === result?.recipe;
  const applied = recipe === appliedRecipe;

  function show(result: SmartGradeResult) {
    stopPreview(ownedPreview);
    if (!result.confidence || recipesEqual(useEditor.getState().recipe, result.recipe)) return;
    ownedPreview.current = result.recipe;
    useEditor.getState().setPreview(result.recipe);
  }

  function analyze() {
    stopPreview(ownedPreview);
    setAppliedRecipe(null);
    setError('');
    const editor = useEditor.getState();
    if (!editor.source || !editor.engine?.width || editor.engine.isLost || editor.restriction) {
      setError('Wait for the photo preview to load, then try again.');
      return;
    }

    const { engine, recipe: base, source } = editor;
    try {
      engine.setRecipe(base);
      const { px, w, h } = engine.renderSmall(256);
      const pixels = { data: px, width: w, height: h };
      const result = buildSmartGrade(pixels, base, intent, intensity, mix);
      setAnalysis({ source, base, pixels, result });
      show(result);
    } catch {
      setAnalysis(null);
      setError('Could not analyze this photo. Try again once the photo is visible.');
    } finally {
      engine.setRecipe(useEditor.getState().preview ?? base);
      editor.redraw();
    }
  }

  function update(look: SmartGradeIntent, amount: number, nextMix: SmartGradeMix = mix) {
    setIntent(look);
    setIntensity(amount);
    setMix(nextMix);
    setAppliedRecipe(null);
    setError('');
    if (!current) return;
    const result = buildSmartGrade(current.pixels, current.base, look, amount, nextMix);
    setAnalysis({ ...current, result });
    // A control change always shows its new result. The comparison remains one click away.
    show(result);
  }

  function apply() {
    const editor = useEditor.getState();
    if (!current || !canApply || current.source !== editor.source || current.base !== editor.recipe || editor.restriction) return;
    stopPreview(ownedPreview);
    editor.replace(current.result.recipe, `Smart Grade · ${SMART_GRADE_LABELS[current.result.intent]}`);
    setAppliedRecipe(useEditor.getState().recipe);
    setAnalysis(null);
  }

  return (
    <section className="edit-coach smart-grade" aria-label="Smart Grade">
      <header className="edit-coach-head">
        <h2><Sparkles size={15} aria-hidden="true" />Smart Grade <span className="smart-grade-badge">Pro</span></h2>
        {access === 'ready' && result && <button className="btn btn-quiet btn-sm" type="button" disabled={!engine} onClick={analyze}>Reanalyze</button>}
      </header>
      {access === 'checking' && <p role="status">Checking Pro access…</p>}
      {access === 'locked' && <>
        <p>Automatically correct tone and color, then fine-tune a look on your device.</p>
        <Link className="btn btn-secondary" href="/pricing">View Pro plans</Link>
      </>}
      {access === 'unavailable' && <>
        <p role="status">Could not check Pro access.</p>
        <button className="btn btn-secondary" type="button" onClick={() => {
          setAccess('checking');
          setAccessAttempt((attempt) => attempt + 1);
        }}>Retry</button>
      </>}
      {access === 'ready' && <>
        <div className="smart-grade-controls">
          <div className="smart-grade-look">
            <label htmlFor="smart-grade-look">Look</label>
            <FieldSelect id="smart-grade-look" label="Look" value={intent} options={looks} onChange={(value) => update(value, intensity)} />
          </div>
          <RangeField label="Intensity" min={0} max={150} step={5} suffix="%" value={intensity} onChange={(value) => update(intent, value)} />
        </div>
        <details className="smart-grade-tune">
          <summary>Tune grade <ChevronDown size={14} aria-hidden="true" /></summary>
          <div className="smart-grade-mix">
            <p>Mix automatic tone, automatic color and the creative look independently.</p>
            {mixControls.map(({ key, label }) => <RangeField key={key} label={label} min={0} max={100} step={5} suffix="%"
              value={mix[key]} onChange={(value) => update(intent, intensity, { ...mix, [key]: value })} />)}
            <button className="btn btn-quiet btn-sm" type="button" disabled={mixControls.every(({ key }) => mix[key] === SMART_GRADE_MIX[key])}
              onClick={() => update(intent, intensity, SMART_GRADE_MIX)}>Reset mix</button>
          </div>
        </details>
        {result?.confidence ? <>
          <div className="smart-grade-report">
            <p className="smart-grade-state" role="status">{showing ? 'Previewing grade' : 'Showing current edit'}</p>
            {result.findings.length > 0 && <ul>{result.findings.map((finding) => <li key={finding}>{finding}</li>)}</ul>}
          </div>
          <div className="smart-grade-actions">
            <button className="btn btn-secondary" type="button" disabled={!canApply} onClick={() =>
              showing ? stopPreview(ownedPreview) : show(result)}>{showing ? 'Show current edit' : 'Preview grade'}</button>
            <button className="btn smart-grade-primary" type="button" disabled={!canApply} onClick={apply}>Apply grade</button>
          </div>
        </> : <>
          {result && <p role="status">{result.findings[0]}</p>}
          {analysis && !current && <p role="status">The edit changed. Analyze it again for a fresh grade.</p>}
          <button className="btn smart-grade-primary" type="button" disabled={!engine} onClick={analyze}>
            Analyze photo
          </button>
        </>}
        {applied && <p className="smart-grade-applied" role="status"><Check size={14} aria-hidden="true" />Grade applied. Undo it in History.</p>}
        {(!!result?.confidence || applied) && intensity > 0 && mix.look > 0 &&
          <button className="btn btn-quiet smart-grade-save" type="button" onClick={() => setPresetName(SMART_GRADE_LABELS[intent])}>
            <BookmarkPlus size={14} aria-hidden="true" /> Save look as preset
          </button>}
        {error && <p role="alert" className="smart-grade-error">{error}</p>}
        {presetName !== null && <AppModal open heading="Save look as preset" onClose={() => setPresetName(null)}
          description="Reuse this creative look in Your presets. Smart Grade analyzes tone and color for each photo.">
          <form className="app-modal-form" onSubmit={(event) => {
            event.preventDefault();
            const name = presetName.trim();
            if (!name || !intensity || !mix.look) return;
            useLibrary.getState().addPreset({
              id: newId(), name, note: `Smart Grade · ${SMART_GRADE_LABELS[intent]}`, collection: 'user',
              recipe: smartGradeLookPreset(intent, intensity, mix.look),
            });
            setPresetName(null);
            toast(`Saved “${name}” to Your presets`);
          }}>
            <label className="app-modal-field">Preset name
              <input className="app-text-input" maxLength={60} required value={presetName} onChange={(event) => setPresetName(event.target.value)} />
            </label>
            <footer className="app-modal-actions">
              <button className="btn btn-secondary" type="button" onClick={() => setPresetName(null)}>Cancel</button>
              <button className="btn btn-primary" type="submit" disabled={!presetName.trim()}>Save preset</button>
            </footer>
          </form>
        </AppModal>}
      </>}
    </section>
  );
}
