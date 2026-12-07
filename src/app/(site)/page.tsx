import Link from 'next/link';
import Image from 'next/image';
import { Suspense } from 'react';
import { ArrowRight, ArrowUpRight, BookOpen, ChartNoAxesColumn, Check, Files, FileSliders, Globe2, Palette, Scaling, ShieldCheck, Sparkles } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { SponsorPlacement } from '@/components/site/SponsorPlacement';
import { supportConfig } from '@/lib/site-support';
import { HomePreview } from '@/components/site/HomePreview';
import { UNITS } from '@/content/course';
import './home.css';

export const metadata = {
  title: 'Free online RAW photo editor and color grading course',
  description: 'Edit RAW and JPEG photos in your browser with local color correction, white balance, curves, masks, scopes, and a practical color grading Academy.',
  keywords: ['free online RAW photo editor', 'online photo editor no upload', 'photo color correction online', 'learn color grading', 'browser Lightroom alternative'],
};

const workflow = [
  { title: 'Organize the shoot', text: 'Import a folder of RAW or JPEG files. Rate and flag frames, group them into albums, and compare selected photos side by side.', image: '/samples/street-cyclist.jpg', action: 'Open Library', href: '/editor' },
  { title: 'Develop the frame', text: 'Set exposure and white balance, shape contrast with curves, and target individual colors. Use local masks to keep the rest of the frame intact.', image: '/samples/aerial-lake.jpg', action: 'Develop a sample', href: '/editor?scene=aerial-lake' },
  { title: 'Deliver the set', text: 'Copy adjustments across a series, export a full-resolution master or a resized copy, and package a batch in one ZIP.', image: '/samples/railway-meadow.jpg', action: 'Resize a photo', href: '/tools#resize' },
];

const utilities = [
  { title: 'Resize & convert', note: 'Make a JPEG, PNG, or WebP copy for delivery.', href: '/tools#resize', icon: Scaling },
  { title: 'Exposure inspector', note: 'Check clipping and get suggestions for light, contrast, and color.', href: '/tools#exposure', icon: ChartNoAxesColumn },
  { title: 'Palette extractor', note: 'Pull a reusable set of colors from a reference photo.', href: '/tools#palette', icon: Palette },
  { title: 'XMP inspector', note: 'Read preset adjustments and import supported settings.', href: '/tools#xmp', icon: FileSliders },
];

export default function Home() {
  const { donation } = supportConfig();
  return (
    <>
      <section className="site-frame home-hero">
        <div className="home-copy">
          <p className="eyebrow">ChromaLab Studio</p>
          <h1 className="display-title">A darkroom in your browser.</h1>
          <p className="home-intro">Organize a shoot, develop RAW photos, and deliver a consistent set. Your originals and edits stay on your device.</p>
          <div className="flex flex-wrap gap-2.5">
            <Link href="/editor" className={buttonVariants({ className: 'site-cta' })}>Open Studio <ArrowUpRight /></Link>
            <Link href="/editor?scene=red-rocks" className={buttonVariants({ variant: 'outline', className: 'site-cta' })}>Edit a sample <ArrowRight /></Link>
          </div>
        </div>
        <HomePreview />
      </section>

      <div className="home-strip">
        <div className="site-frame home-strip-inner">
          <div><b>RAW + JPEG</b><span>Camera files and common formats</span></div>
          <div><b>Curves + masks</b><span>Global and local adjustments</span></div>
          <div><b>Batch export</b><span>Full-resolution files and ZIP</span></div>
          <div><b>On-device</b><span>Local photo catalog and recipes</span></div>
        </div>
      </div>

      <section id="workspace" className="site-frame home-workspace">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div><p className="eyebrow mb-2">Studio workflow</p><h2 className="section-title">From import to export.</h2></div>
          <Link href="/presets" className={buttonVariants({ variant: 'outline' })}>Browse presets <ArrowRight /></Link>
        </div>
        <div className="home-workspace-grid">
          {workflow.map(({ href, title, text, image, action }) => (
            <article key={title} className="workspace-card">
              <div className="workspace-image"><Image alt="" src={image} fill sizes="(max-width: 680px) 100vw, 33vw" /></div>
              <div className="workspace-body"><h3>{title}</h3><p>{text}</p><Link className="home-text-link" href={href}>{action}<ArrowUpRight size={15} /></Link></div>
            </article>
          ))}
        </div>
      </section>

      <Suspense fallback={null}><SponsorPlacement placement="home" className="site-frame mt-8" /></Suspense>

      <section className="site-frame home-tools">
        <div><p className="eyebrow mb-2">Utilities</p><h2 className="section-title">Work on a single file.</h2><p className="mt-3 max-w-md text-fg-2">Open a tool directly for quick exports, exposure checks, and preset work.</p></div>
        <ul>{utilities.map(({ title, note, href, icon: Icon }) => <li key={title}><Link href={href}><Icon size={19} /><span><strong>{title}</strong><span>{note}</span></span><ArrowUpRight size={16} /></Link></li>)}</ul>
      </section>

      <section className="site-frame home-story">
        <div className="home-story-image"><Image src="/samples/mossy-waterfall.jpg" alt="Water moving over mossy rocks" fill sizes="(max-width: 750px) 100vw, 58vw" /></div>
        <div className="home-story-copy">
          <p className="eyebrow">ChromaLab Academy</p><h2 className="section-title">Learn with the same tools you edit with.</h2>
          <p>Begin with exposure and white balance, then build up to curves, masks, and a finished series. The {UNITS.length}-unit path includes quick checks, review of missed answers, and tasks on real photos.</p>
          <Link href="/learn" className={buttonVariants({ variant: 'outline', className: 'site-cta self-start' })}>Start with exposure <ArrowRight /></Link>
        </div>
      </section>

      <section className="site-frame home-capabilities" aria-labelledby="capabilities-title">
        <div className="home-section-heading"><p className="eyebrow"><Sparkles size={14} /> A smarter photo workflow</p><h2 id="capabilities-title" className="section-title">Everything you need to make color feel intentional.</h2><p>ChromaLab combines a private online RAW editor with a visual color grading course, so every slider has a reason behind it.</p></div>
        <div className="home-capability-grid">
          {[
            { icon: Globe2, title: 'Edit in your browser', text: 'Open RAW, JPEG, PNG, TIFF, and modern image formats without installing a desktop editor.' },
            { icon: ShieldCheck, title: 'Private by design', text: 'Your originals, recipes, and learning progress stay on your device while you work.' },
            { icon: BookOpen, title: 'Learn as you edit', text: 'Follow lessons on exposure, white balance, curves, masks, color mixer, and cinematic grading.' },
            { icon: Check, title: 'Finish with confidence', text: 'Use scopes, clipping checks, export recipes, and clear explanations before you deliver.' },
          ].map(({ icon: Icon, title, text }) => <article key={title} className="home-capability"><Icon size={19} /><h3>{title}</h3><p>{text}</p></article>)}
        </div>
      </section>

      <section className="site-frame home-search-content" aria-labelledby="search-content-title">
        <div><p className="eyebrow mb-2">For photographers, students, and creators</p><h2 id="search-content-title" className="section-title">A free Lightroom alternative for learning color.</h2></div>
        <div className="home-search-copy"><p>Use ChromaLab as an online RAW photo editor for everyday corrections, a color grading tool for creative looks, or a photography learning path when you want to understand why an edit works.</p><p>Start with a sample photo, bring your own camera files, or use the exposure inspector and palette extractor for quick jobs. Upgrade when Smart Grade, delivery profiles, saved recipes, and ad-free public pages become part of your regular workflow.</p><div className="flex flex-wrap gap-2"><Link href="/learn" className={buttonVariants({ variant: 'outline' })}>Learn color grading <ArrowRight /></Link><Link href="/tools" className={buttonVariants({ variant: 'ghost' })}>Explore photo tools <ArrowUpRight /></Link></div></div>
      </section>

      <section className="site-frame home-plans">
        <div><p className="eyebrow mb-2"><Files size={14} className="mr-2 inline" />Free & Pro</p><h2 className="section-title">Make your first edit for free.</h2><p className="mt-3 text-fg-2">The editor, batch export, and photo utilities are included. Pro adds Smart Grade, reusable delivery settings, numbered contact sheets, and advanced grading labs.</p></div>
        <div className="flex flex-wrap gap-2">
          <Link href="/pricing" className={buttonVariants({ variant: 'outline', className: 'site-cta' })}>Compare plans <ArrowRight /></Link>
          {donation && <Link href="/support#donate" className={buttonVariants({ variant: 'ghost', className: 'site-cta' })}>Support ChromaLab</Link>}
        </div>
      </section>
    </>
  );
}
