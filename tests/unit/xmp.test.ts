import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseXmp } from '@/lib/recipe/files';

const fixture = readFileSync(new URL('../fixtures/sample-warm-fade.xmp', import.meta.url), 'utf8');

describe('XMP import', () => {
  it('maps supported settings and reports unsupported ones', () => {
    const r = parseXmp(fixture);
    expect(r.name).toBe('Warm Fade');
    expect(r.recipe.temp).toBe(12);
    expect(r.recipe.exposure).toBeCloseTo(0.2);
    expect(r.recipe.highlights).toBe(-40);
    expect(r.recipe.hsl[1].h).toBe(-5);
    expect(r.recipe.hsl[3].s).toBe(-30);
    expect(r.recipe.grading.shadows).toEqual({ hue: 200, sat: 20, lum: 0 });
    expect(r.recipe.curves.rgb).toHaveLength(4);
    expect(r.recipe.curves.rgb[0][1]).toBeCloseTo(20 / 255);
    expect(r.unsupported.sort()).toEqual(['Clarity2012', 'Dehaze', 'Texture']);
  });

  it('handles element-style settings and escaped names', () => {
    const xmp = `<x:xmpmeta><rdf:RDF><rdf:Description xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/">
      <crs:Exposure2012>-0.50</crs:Exposure2012><crs:Name><rdf:Alt><rdf:li>Rock &amp; Roll</rdf:li></rdf:Alt></crs:Name>
      <crs:ToneCurvePV2012Red><rdf:Seq><rdf:li>0, 0</rdf:li><rdf:li>255, 230</rdf:li></rdf:Seq></crs:ToneCurvePV2012Red>
    </rdf:Description></rdf:RDF></x:xmpmeta>`;
    const r = parseXmp(xmp);
    expect(r.name).toBe('Rock & Roll');
    expect(r.recipe.exposure).toBe(-0.5);
    expect(r.recipe.curves.r[1][1]).toBeCloseTo(230 / 255);
  });

  it('rejects files without Camera Raw settings', () => {
    expect(() => parseXmp('<xml/>')).toThrow();
  });
});
