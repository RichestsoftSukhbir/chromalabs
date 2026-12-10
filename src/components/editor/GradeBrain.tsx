'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { ProBadge, requirePro } from '@/components/ui/ProGate';
import { useProStatus } from '@/lib/billing/use-pro';
import { matchStyle, readScene, sceneFeatures, suggestGrades, suggestionRecipe, type Features, type GradeSuggestion, type Memory, type SceneTag, type StyleMatch } from '@/lib/brain';
import type { Recipe } from '@/lib/recipe/recipe';
import { listProjects } from '@/lib/storage';
import { useEditor, type SourceInfo } from '@/store/editor';

type Card = { id: string; title: string; reason: string; teaches?: string; recipe: Recipe; thumb?: string; neighbours?: StyleMatch['neighbours'] };
type Analysis = { source: SourceInfo; base: Recipe; features: Features; tags: SceneTag[]; cards: Card[] };

/** Renders small previews of each recipe with the live engine, then restores it. */
function thumbs(recipes: Recipe[]): (string | undefined)[] {
  const e = useEditor.getState();
  const engine = e.engine;
  if (!engine || engine.isLost) return recipes.map(() => undefined);
  const out: (string | undefined)[] = [];
  const c = document.createElement('canvas');
  try {
    for (const r of recipes) {
      engine.setRecipe(r);
      const { px, w, h } = engine.renderSmall(176);
      c.width = w; c.height = h;
      c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.buffer as ArrayBuffer, px.byteOffset, px.byteLength), w, h), 0, 0);
      out.push(c.toDataURL('image/jpeg', 0.82));
    }
  } catch { while (out.length < recipes.length) out.push(undefined); }
  finally { engine.setRecipe(e.preview ?? e.recipe); e.redraw(); }
  return out;
}

export function GradeBrain() {
  const source = useEditor((s) => s.source);
  const recipe = useEditor((s) => s.recipe);
  const preview = useEditor((s) => s.preview);
  const engine = useEditor((s) => s.engine);
  const projectId = useEditor((s) => s.projectId);
  const pro = useProStatus();
  const [open, setOpen] = useState(true);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [style, setStyle] = useState<Card | null | 'none'>(null);
  const owned = useRef<Recipe | null>(null);

  const stop = () => { const e = useEditor.getState(); if (owned.current && e.preview === owned.current) e.setPreview(null); owned.current = null; };
  useEffect(() => stop, [source, recipe]);

  function analyze() {
    const e = useEditor.getState();
    if (!e.source || !e.engine) return;
    stop();
    const s = e.source.sample;
    const features = sceneFeatures({ data: s.data, width: s.width, height: s.height });
    const suggestions = suggestGrades(features, e.recipe).slice(0, 6);
    const recipes = suggestions.map((g: GradeSuggestion) => suggestionRecipe(e.recipe, g));
    const t = thumbs(recipes);
    setAnalysis({
      source: e.source, base: e.recipe, features, tags: readScene(features).slice(0, 4),
      cards: suggestions.map((g, i) => ({ id: g.id, title: g.title, reason: g.reason, teaches: g.teaches, recipe: recipes[i], thumb: t[i] })),
    });
    setStyle(null);
  }

  async function learnStyle() {
    if (!(await requirePro('styleMemory')) || !analysis) return;
    const all = await listProjects();
    const memories: Memory[] = all.filter((p) => p.id !== projectId && p.features).map((p) => ({ id: p.id, name: p.name, features: p.features!, recipe: p.recipe, thumbnail: p.thumbnail }));
    const m = matchStyle(analysis.features, memories, useEditor.getState().recipe);
    if (!m) { setStyle('none'); return; }
    const [thumb] = thumbs([m.recipe]);
    setStyle({ id: 'style', title: 'Your style', reason: `Blended from your edits of ${m.neighbours.map((n) => n.memory.name).join(', ')}, the photos most like this one.`, recipe: m.recipe, thumb, neighbours: m.neighbours });
  }

  if (!source) return null;
  const fresh = analysis?.source === source && analysis.base === recipe;

  const act = (c: Card, how: 'preview' | 'apply') => {
    const e = useEditor.getState();
    if (how === 'apply') { stop(); e.replace(c.recipe, `Suggestion · ${c.title}`); return; }
    if (owned.current === c.recipe && e.preview === c.recipe) { stop(); return; }
    stop(); owned.current = c.recipe; e.setPreview(c.recipe);
  };

  const card = (c: Card) => {
    const showing = preview === c.recipe;
    return (
      <li key={c.id} className="brain-card">
        <button type="button" className="brain-thumb" aria-pressed={showing} aria-label={`Preview ${c.title}`} onClick={() => act(c, 'preview')}>
          {/* eslint-disable-next-line @next/next/no-img-element -- rendered preview data URL */}
          {c.thumb ? <img src={c.thumb} alt="" /> : <span />}
        </button>
        <div className="brain-copy">
          <h3>{c.title}</h3>
          <p>{c.reason}</p>
          {c.teaches && <p className="brain-teach"><Icon name="lightbulb" size={12} />{c.teaches}</p>}
          <div className="brain-actions">
            <button type="button" className="btn btn-quiet btn-sm" aria-pressed={showing} onClick={() => act(c, 'preview')}>{showing ? 'End preview' : 'Preview'}</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => act(c, 'apply')}>Apply</button>
          </div>
        </div>
      </li>
    );
  };

  return (
    <section className="brain" aria-label="Grade suggestions">
      <header className="brain-head">
        <button type="button" className="brain-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name="brain" size={15} /><h2>Suggestions</h2><Icon name={open ? 'caretDown' : 'caretRight'} size={12} />
        </button>
        {open && <button type="button" className="btn btn-quiet btn-sm" disabled={!engine} onClick={analyze}>{analysis?.source === source ? 'Refresh' : 'Read photo'}</button>}
      </header>
      {open && (!analysis || analysis.source !== source) && <p className="brain-note">Reads the light, color and content of this photo and suggests grades that suit it, with the reason for each.</p>}
      {open && analysis?.source === source && <>
        {!!analysis.tags.length && (
          <ul className="brain-tags" aria-label="What this photo looks like">
            {analysis.tags.map((t) => <li key={t.id} title={t.evidence}>{t.label}<span className="mono">{Math.round(t.confidence * 100)}%</span></li>)}
          </ul>
        )}
        {!fresh && <p className="brain-note" role="status">The edit changed. Refresh to suggest from the current settings.</p>}
        <ul className="brain-list">{analysis.cards.map(card)}</ul>
        <div className="brain-style">
          <div className="brain-style-head"><span>Learned from your edits</span><ProBadge /></div>
          {style && style !== 'none' ? <ul className="brain-list">{card(style)}</ul>
            : style === 'none' ? <p className="brain-note">Edit a few more photos first. Style memory compares this photo with ones you have already graded.</p>
              : <button type="button" className="btn btn-secondary btn-sm" onClick={() => void learnStyle()}><Icon name="brain" size={14} />{pro === 'pro' ? 'Suggest my style' : 'Suggest my style (Pro)'}</button>}
        </div>
      </>}
    </section>
  );
}
