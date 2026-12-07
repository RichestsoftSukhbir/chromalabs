import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ArrowDownRight, ChartNoAxesColumn, FileSliders, Palette, Scaling } from 'lucide-react';
import { PaletteExtractor, XmpInspector } from '@/components/site/Tools';
import { SponsorPlacement } from '@/components/site/SponsorPlacement';
import { ExposureInspector, PhotoResizer } from '@/components/site/PhotoTools';
import './tools.css';

export const metadata: Metadata = { title: 'Photo tools', description: 'Resize photos, inspect exposure and XMP presets, and extract palettes locally in your browser.' };

const tools = [
  { id: 'resize', title: 'Resize & convert', description: 'Make a JPEG, PNG, or WebP copy at a chosen size. Aspect ratio is preserved and metadata is removed.', icon: Scaling, content: PhotoResizer },
  { id: 'exposure', title: 'Exposure inspector', description: 'Inspect brightness and individual RGB channels. See near-black and near-white areas and get suggestions for your next edit.', icon: ChartNoAxesColumn, content: ExposureInspector },
  { id: 'palette', title: 'Palette extractor', description: 'Find dominant colors in a photo and copy their hex values.', icon: Palette, content: PaletteExtractor },
  { id: 'xmp', title: 'XMP preset inspector', description: 'See which Lightroom or Camera Raw preset settings Studio can reproduce. Save the mapped adjustments as a ChromaLab preset.', icon: FileSliders, content: XmpInspector },
];

export default function ToolsPage() {
  return (
    <div className="site-frame tools-page">
      <header className="tools-header"><p className="eyebrow">ChromaLab utilities</p><h1 className="section-title">Photo tools</h1>
        <p>Quick jobs for your images and presets. Each tool reads files on your device.</p>
      </header>
      <div className="tools-layout">
        <nav aria-label="Photo tools" className="tools-nav">
          {tools.map(({ id, title, icon: Icon }) => <a key={id} href={`#${id}`}><Icon size={16} />{title}<ArrowDownRight size={13} /></a>)}
        </nav>
        <div className="tools-list">
          {tools.map(({ id, title, description, icon: Icon, content: Tool }) => (
            <section key={id} id={id} className="tool-section" aria-labelledby={`${id}-title`}>
              <header><h2 id={`${id}-title`}><Icon size={18} />{title}</h2><p>{description}</p></header>
              <Tool />
            </section>
          ))}
          <Suspense fallback={null}><SponsorPlacement placement="tools" /></Suspense>
        </div>
      </div>
    </div>
  );
}
