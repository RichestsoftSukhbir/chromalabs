import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Check, ShieldCheck, Sparkles } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';

export const metadata: Metadata = { alternates: { canonical: '/lightroom-alternative' },
  title: 'Free Lightroom Alternative in Your Browser',
  description: 'Try a free private Lightroom alternative in your browser. Edit RAW photos locally, learn color grading, practice on real challenges, and export without uploading originals.',
};

const features = [
  'Edit RAW and JPEG photos with exposure, white balance, curves, masks, and color tools.',
  'Keep originals and recipes on your device while you work.',
  'Learn color grading through interactive lessons and scored editing practice.',
  'Use private tools for RAW conversion, XMP inspection, exposure checks, and palettes.',
];

export default function LightroomAlternativePage() {
  return (
    <main className="site-frame py-12 md:py-16">
      <header className="max-w-3xl">
        <p className="eyebrow">A simpler Lightroom alternative</p>
        <h1 className="display-title mt-3">Free Lightroom alternative in your browser</h1>
        <p className="mt-5 max-w-2xl text-[17px] leading-7 text-fg-2">ChromaLab is a private browser workspace for photographers who want RAW editing practice and useful color tools without handing their originals to a server.</p>
        <div className="mt-7 flex flex-wrap gap-3"><Link href="/editor" className={buttonVariants({ className: 'site-cta' })}>Open Studio <ArrowRight /></Link><Link href="/practice" className={buttonVariants({ variant: 'outline' })}>Try editing practice</Link></div>
      </header>
      <section className="mt-12 grid gap-4 md:grid-cols-3">
        <article className="border border-line bg-panel p-5"><ShieldCheck className="text-accent" size={21} /><h2 className="mt-4 font-medium">Private by design</h2><p className="mt-2 text-fg-2">Your working photos stay on your device while you edit.</p></article>
        <article className="border border-line bg-panel p-5"><Sparkles className="text-accent" size={21} /><h2 className="mt-4 font-medium">Learn the why</h2><p className="mt-2 text-fg-2">Build editing skill with guided color grading lessons and challenges.</p></article>
        <article className="border border-line bg-panel p-5"><Check className="text-accent" size={21} /><h2 className="mt-4 font-medium">Start free</h2><p className="mt-2 text-fg-2">Open the editor, use sample photos, and explore core tools without installing software.</p></article>
      </section>
      <section className="mt-12 max-w-3xl border-t border-line pt-8">
        <h2 className="text-2xl font-medium">What you can do in ChromaLab</h2>
        <ul className="mt-5 grid gap-3 text-fg-2">{features.map((feature) => <li key={feature} className="flex gap-3"><Check className="mt-1 shrink-0 text-accent" size={16} />{feature}</li>)}</ul>
      </section>
      <section className="mt-12 max-w-3xl border-t border-line pt-8">
        <h2 className="text-2xl font-medium">Is ChromaLab a Lightroom replacement?</h2>
        <p className="mt-4 leading-7 text-fg-2">ChromaLab focuses on the most useful parts of a private RAW workflow: developing photos, learning color, practicing corrections, and exporting finished files. It is a lightweight alternative for people who want to edit in a browser and understand their tools, not a full replacement for every catalog, print, or cloud feature.</p>
        <p className="mt-4 leading-7 text-fg-2">Compare the <Link className="text-accent underline underline-offset-4" href="/tools">private photo tools</Link>, then open <Link className="text-accent underline underline-offset-4" href="/learn">the color grading course</Link> to build a repeatable workflow.</p>
      </section>
    </main>
  );
}
