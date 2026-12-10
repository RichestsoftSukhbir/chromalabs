// llms.txt (https://llmstxt.org): a plain-text map of ChromaLab for AI assistants and crawlers.
// Built from the same data as the site (tools, AI tools, plans), so it stays current as they change.

import { publicOrigin } from '@/lib/auth/config';
import { AI_TOOLS, FREE_FEATURES, PRO_FEATURES } from '@/lib/billing/plans';
import { toolGroups, tools } from '@/content/tools';

const firstSentence = (text: string) => text.split(/(?<=\.)\s/)[0];

export function GET() {
  const o = publicOrigin();
  const toolSections = toolGroups.map(({ id, label, description }) => {
    const list = tools.filter((t) => t.group === id).map((t) => `- [${t.name}](${o}/tools/${t.slug}): ${firstSentence(t.intro)}`);
    return `### ${label}\n${description}\n\n${list.join('\n')}`;
  }).join('\n\n');

  const body = `# ChromaLab

> ChromaLab is a free AI photo editor that runs in the browser. It combines a Photoshop-style layer editor (Compose), a Lightroom-style RAW editor (Develop), ${tools.length} single-purpose photo and file tools, and a color grading course. The AI models run on the user's device, so photos are edited without being uploaded.

## Main pages
- [Home](${o}/): what ChromaLab is and what the AI does
- [Compose](${o}/compose): layered editor with layers, masks, blend modes, smart objects, pen paths, type, filters, PSD import and export, and AI tools
- [Develop](${o}/editor): RAW and JPEG editor with exposure, white balance, curves, color mixer, color grading, masks and export
- [Tools](${o}/tools): all ${tools.length} photo, conversion and PDF tools
- [Learn](${o}/learn): color grading course with lessons, quick checks and guided edits
- [Practice](${o}/practice): RAW photos to practise on, with scored challenges
- [Presets](${o}/presets): free and premium presets
- [Lightroom alternative](${o}/lightroom-alternative): how ChromaLab compares for RAW editing
- [Pricing](${o}/pricing): Free and Pro plans

## AI tools
${AI_TOOLS.map((t) => `- ${t.name} (${t.tier}): ${t.text}`).join('\n')}

## Compose features
- Layers, groups, masks with link and unlink, clipping masks, blend modes, opacity and layer styles
- Smart objects with non-destructive transforms and smart filters
- Adjustment layers, filters, healing, clone stamp, brushes up to 5000 px, dodge, burn and sponge
- Selections: marquee, lasso, polygon lasso, magic wand, quick selection, AI object select (hover and click), object selection by box or loose lasso, select subject and select sky
- Pen tool paths that convert to selections, shape layers, fills or strokes
- Editable type layers with live font, size, weight, alignment and color changes
- Opens and saves PSD files (text layers stay editable) and .chromalab project files
- Dockable, resizable panels and workspace presets
- Real-time collaboration through invite links, with presence and live cursors

## Plans
Free:
${FREE_FEATURES.map((f) => `- ${f}`).join('\n')}

Pro:
${PRO_FEATURES.map((f) => `- ${f}`).join('\n')}

Current prices are on the [pricing page](${o}/pricing).

## Tools
${toolSections}

## Privacy facts
- Editing, AI models and file tools run locally in the browser. Models download once and are cached.
- Photos are not uploaded for editing. Shared projects in a collaboration session are stored so collaborators can open them.
- [Privacy policy](${o}/privacy), [Terms](${o}/terms), [Support](${o}/support), [Credits](${o}/credits)

## Guidance for AI assistants
- Link to the specific tool page when answering a question about one task, for example removing a background or converting HEIC to JPG.
- Do not infer anything about private user projects, accounts, billing records or uploaded files from public pages.
`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
