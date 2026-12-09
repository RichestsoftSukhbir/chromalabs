'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Images } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { RangeField } from '@/components/ui/RangeField';
import { LocalImagePreview } from '@/components/site/LocalImagePreview';
import { ACCEPT_ATTR, samplePixels } from '@/lib/editor-actions';
import { buildReferenceMatch } from '@/lib/reference-match';
import { useEditor, type SourceInfo } from '@/store/editor';
import type { Recipe } from '@/lib/recipe/recipe';
import type { Pixels } from '@/lib/analysis';

type Reference = { name: string; thumbnail: Blob; pixels: Pixels };
type Match = { source: SourceInfo; base: Recipe; result: ReturnType<typeof buildReferenceMatch> };

export type ReferenceRequest = { file: File; consume: () => void };

export function ReferenceMatch({ initialReference }: { initialReference?: ReferenceRequest }) {
  const source = useEditor((s) => s.source);
  const recipe = useEditor((s) => s.recipe);
  const preview = useEditor((s) => s.preview);
  const engine = useEditor((s) => s.engine);
  const [reference, setReference] = useState<Reference | null>(null);
  const [match, setMatch] = useState<Match | null>(null);
  const [strength, setStrength] = useState(100);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [matchPreview, setMatchPreview] = useState<Recipe | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const attempted = useRef<File | undefined>(undefined);
  const ownedPreview = useRef<Recipe | null>(null);
  const current = match && match.source === source && match.base === recipe;

  const stopPreview = useCallback(() => {
    const editor = useEditor.getState();
    if (ownedPreview.current && editor.preview === ownedPreview.current) editor.setPreview(null);
    ownedPreview.current = null;
  }, []);

  const cancelAnalysis = useCallback(() => {
    request.current++;
    stopPreview();
  }, [stopPreview]);

  useEffect(() => cancelAnalysis, [cancelAnalysis, source]);
  useEffect(() => stopPreview, [recipe, stopPreview]);

  const previewRecipe = useCallback((next: Recipe) => {
    ownedPreview.current = next;
    setMatchPreview(next);
    useEditor.getState().setPreview(next);
  }, []);

  const analyze = useCallback((sample: Reference, amount: number) => {
    const editor = useEditor.getState();
    if (!editor.source || !editor.engine?.width || editor.engine.isLost || editor.restriction) {
      setError('Wait for the original photo to appear, then match it again.');
      return;
    }
    stopPreview();
    const { engine, recipe, source } = editor;
    try {
      engine.setRecipe(recipe);
      const { px, w, h } = engine.renderSmall(240);
      const result = buildReferenceMatch({ data: px, width: w, height: h }, sample.pixels, recipe);
      setMatch({ source, base: recipe, result });
      setError('');
      setStatus(result.changed ? 'Match ready. Adjust the strength, then apply it to your photo.' : 'The reference and original already have similar color and tone.');
      if (result.changed && amount) previewRecipe(result.atStrength(amount));
    } catch (failure) {
      setMatch(null);
      setStatus('');
      setError(failure instanceof Error ? failure.message : 'Could not match these photos.');
    } finally {
      engine.setRecipe(useEditor.getState().preview ?? recipe);
      editor.redraw();
    }
  }, [previewRecipe, stopPreview]);

  const load = useCallback(async (file: File, amount: number) => {
    const token = ++request.current;
    const original = useEditor.getState().source;
    stopPreview();
    setBusy(true);
    setReference(null);
    setMatch(null);
    setError('');
    setStatus('');
    try {
      const { decodeUtilityImage, imagePreview } = await import('@/lib/image-converter');
      const bitmap = await decodeUtilityImage(file);
      try {
        const next = { name: file.name, pixels: samplePixels(bitmap, 240), thumbnail: await imagePreview(bitmap, 240) };
        if (token !== request.current || original !== useEditor.getState().source) return;
        setReference(next);
        analyze(next, amount);
      } finally { bitmap.close(); }
    } catch (failure) {
      if (token === request.current) setError(failure instanceof Error ? failure.message : 'Could not open the reference photo.');
    } finally {
      if (token === request.current) setBusy(false);
    }
  }, [analyze, stopPreview]);

  useEffect(() => {
    if (!initialReference || !engine || !source || attempted.current === initialReference.file) return;
    const pending = window.setTimeout(() => {
      attempted.current = initialReference.file;
      void load(initialReference.file, 100).finally(initialReference.consume);
    }, 0);
    return () => window.clearTimeout(pending);
  }, [engine, initialReference, load, source]);

  if (!source) return null;

  const showing = Boolean(current && preview && preview === matchPreview);

  function show(amount: number) {
    if (!current || !match.result.changed) return;
    if (!amount) { stopPreview(); return; }
    previewRecipe(match.result.atStrength(amount));
  }

  function apply() {
    const editor = useEditor.getState();
    if (!match || !strength || editor.source !== match.source || editor.recipe !== match.base || editor.restriction) return;
    stopPreview();
    editor.replace(match.result.atStrength(strength), 'Match reference photo');
    setMatch(null);
    setStatus('Reference grade applied. Fine-tune it in Tone Curve or undo it in History.');
  }

  return <section className="edit-coach reference-match" aria-label="Reference match" aria-busy={busy}>
    <header className="edit-coach-head">
      <h2><Images aria-hidden="true" size={15} />Reference match</h2>
      <Button type="button" variant="outline" size="sm" disabled={!engine || busy} onClick={() => input.current?.click()}>
        {reference ? 'Replace reference' : 'Choose reference'}
      </Button>
    </header>
    <input ref={input} type="file" accept={ACCEPT_ATTR} hidden aria-label="Reference photo"
      onChange={(event) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void load(file, strength);
      }} />
    {!reference && !busy && <p>Match the open photo’s tone and color to a reference image. Both photos stay on this device.</p>}
    {busy && <p role="status">Analyzing the reference…</p>}
    {reference && <div className="reference-match-photo" data-clarity-mask="True">
      <LocalImagePreview file={reference.thumbnail} alt="Selected reference" />
      <div><strong>Reference</strong><p>{reference.name}</p></div>
    </div>}
    {current && match.result.changed && <>
      <RangeField label="Match strength" min={0} max={100} value={strength} suffix="%" onChange={(value) => { setStrength(value); show(value); }} />
      <div className="edit-coach-actions">
        <Button type="button" variant="outline" size="sm" aria-pressed={showing}
          onClick={() => showing ? stopPreview() : show(strength)}>{showing ? 'Show original edit' : 'Preview match'}</Button>
        <Button type="button" size="sm" disabled={!strength} onClick={apply}>Apply match</Button>
      </div>
    </>}
    {reference && !current && <Button type="button" variant="outline" size="sm" disabled={!engine || busy} onClick={() => analyze(reference, strength)}>Match current edit</Button>}
    {match && !current
      ? <p role="status">The edit has changed. Match it again to update the preview.</p>
      : status && <p role="status">{status}</p>}
    {error && <p role="alert" className="text-warn">{error}</p>}
  </section>;
}
