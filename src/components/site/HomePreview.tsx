'use client';

import { useState } from 'react';
import { ScanLine } from 'lucide-react';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { GradePreview } from './GradePreview';
import type { DeepPartialRecipe } from '@/lib/recipe/recipe';

const looks: { label: string; recipe: DeepPartialRecipe }[] = [
  { label: 'Warm editorial', recipe: { exposure: 0.18, highlights: -24, shadows: 28, dehaze: 14, temp: 10, vibrance: 20, curves: { rgb: [[0, 0.02], [0.3, 0.25], [0.73, 0.81], [1, 1]] }, grading: { shadows: { hue: 193, sat: 26 }, highlights: { hue: 37, sat: 25 } } } },
  { label: 'Cool dusk', recipe: { exposure: -0.28, temp: -15, highlights: -30, contrast: 16, grading: { shadows: { hue: 218, sat: 28 }, highlights: { hue: 310, sat: 14 } } } },
  { label: 'Monochrome', recipe: { saturation: -100, contrast: 28, exposure: 0.12, highlights: -16, grain: 22, vignette: -18 } },
];

export function HomePreview() {
  const [look, setLook] = useState(looks[0].label);
  const active = looks.find((item) => item.label === look) ?? looks[0];
  return (
    <figure className="home-preview">
      <div className="preview-top"><span><ScanLine size={15} /> Live grade preview</span><span className="mono">FUJIFILM X-T30 III</span></div>
      <GradePreview scene="red-rocks" recipe={active.recipe} />
      <figcaption className="preview-caption">
        <div><strong>Red rocks at sunrise</strong><span>Drag the divider to compare</span></div>
        <ToggleGroup value={[look]} onValueChange={(values) => { if (values[0]) setLook(values[0]); }} aria-label="Preview look" size="sm">
          {looks.map((item) => <ToggleGroupItem key={item.label} value={item.label} className="px-2 text-xs data-pressed:bg-primary data-pressed:text-primary-foreground">{item.label}</ToggleGroupItem>)}
        </ToggleGroup>
      </figcaption>
    </figure>
  );
}
