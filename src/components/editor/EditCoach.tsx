'use client';

import { useEffect, useRef, useState } from 'react';
import { ScanLine } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getEditSuggestions, type EditSuggestion } from '@/lib/edit-suggestions';
import { applyPartial, CONTROLS, type Recipe } from '@/lib/recipe/recipe';
import { useEditor, type SourceInfo } from '@/store/editor';

type Report = { source: SourceInfo; recipe: Recipe; suggestions: EditSuggestion[] };

function stopPreview(ref: { current: Recipe | null }) {
  const editor = useEditor.getState();
  if (ref.current && editor.preview === ref.current) editor.setPreview(null);
  ref.current = null;
}

export function EditCoach() {
  const source = useEditor((state) => state.source);
  const recipe = useEditor((state) => state.recipe);
  const preview = useEditor((state) => state.preview);
  const engine = useEditor((state) => state.engine);
  const [report, setReport] = useState<Report | null>(null);
  const [feedback, setFeedback] = useState('');
  const [previewed, setPreviewed] = useState<{ suggestion: EditSuggestion; recipe: Recipe } | null>(null);
  const ownedPreview = useRef<Recipe | null>(null);
  const samePhoto = report?.source === source;
  const current = samePhoto && report?.recipe === recipe;

  useEffect(() => {
    const ref = ownedPreview;
    return () => stopPreview(ref);
  }, [source, recipe]);

  if (!source) return null;

  function analyze() {
    stopPreview(ownedPreview);
    setPreviewed(null);
    const editor = useEditor.getState();
    if (!editor.engine || editor.engine.isLost || !editor.source) {
      setFeedback('The photo preview is still unavailable. Try again once it is visible.');
      return;
    }

    try {
      editor.engine.setRecipe(editor.recipe);
      const { px, w, h } = editor.engine.renderSmall(224);
      const suggestions = getEditSuggestions({ data: px, width: w, height: h }, editor.recipe);
      setReport({ source: editor.source, recipe: editor.recipe, suggestions });
      setFeedback('');
    } catch {
      setReport(null);
      setFeedback('Could not read this preview. Try checking the photo again.');
    } finally {
      editor.engine.setRecipe(editor.preview ?? editor.recipe);
      editor.redraw();
    }
  }

  function change(suggestion: EditSuggestion, action: 'preview' | 'apply') {
    const editor = useEditor.getState();
    if (report?.source !== editor.source || report?.recipe !== editor.recipe || editor.restriction) {
      setFeedback('Check the current edit again to refresh its suggestions.');
      return;
    }

    const wasPreviewed = previewed?.suggestion === suggestion && editor.preview === previewed.recipe;
    stopPreview(ownedPreview);
    setPreviewed(null);

    const next = applyPartial(editor.recipe, { [suggestion.key]: suggestion.value });
    if (action === 'apply') {
      editor.replace(next, `Edit coach · ${CONTROLS[suggestion.key].label}`);
      setFeedback(`${suggestion.title} applied. You can undo it in History.`);
    } else if (!wasPreviewed) {
      ownedPreview.current = next;
      setPreviewed({ suggestion, recipe: next });
      editor.setPreview(next);
    }
  }

  return (
    <section className="edit-coach" aria-label="Edit coach">
      <header className="edit-coach-head">
        <h2><ScanLine size={15} aria-hidden />Edit coach</h2>
        <Button type="button" variant="outline" size="sm" disabled={!engine} onClick={analyze}>{samePhoto ? 'Recheck' : 'Check photo'}</Button>
      </header>
      {!samePhoto && <p>Check this edit for light, contrast, and color suggestions. Analysis stays on this device.</p>}
      {samePhoto && current && !report.suggestions.length && <p role="status">No strong light, contrast, or color issues stood out in this edit.</p>}
      {samePhoto && current && !!report.suggestions.length && <ul className="edit-coach-results" aria-label="Suggested edits">
        {report.suggestions.map((suggestion) => {
          const control = CONTROLS[suggestion.key];
          const active = previewed?.suggestion === suggestion && preview === previewed.recipe;
          const setting = `${control.label} ${suggestion.value > 0 ? '+' : ''}${suggestion.value.toFixed(control.digits ?? 0)}${control.unit ? ` ${control.unit}` : ''}`;
          return <li key={suggestion.key}>
            <h3>{suggestion.title}</h3>
            <p>{suggestion.reason}</p>
            <div className="edit-coach-setting">{setting}</div>
            <div className="edit-coach-actions">
              <Button type="button" size="sm" variant="outline" aria-label={`Preview ${suggestion.title.toLowerCase()}`} aria-pressed={active}
                onClick={() => change(suggestion, 'preview')}>{active ? 'End preview' : 'Preview'}</Button>
              <Button type="button" size="sm" variant="default" aria-label={`Apply ${suggestion.title.toLowerCase()}`} onClick={() => change(suggestion, 'apply')}>Apply</Button>
            </div>
          </li>;
        })}
      </ul>}
      {samePhoto && (!current || feedback) && <p role="status">{feedback || 'The edit changed. Recheck to get current suggestions.'}</p>}
      {!samePhoto && feedback && !report && <p role="status">{feedback}</p>}
    </section>
  );
}
