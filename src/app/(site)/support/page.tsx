import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight, BarChart3, HeartHandshake, Megaphone, ShieldCheck, Sparkles } from 'lucide-react';
import { Suspense } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { SponsorPlacement } from '@/components/site/SponsorPlacement';
import { supportConfig } from '@/lib/site-support';

export const metadata: Metadata = { title: 'Support and Sponsor ChromaLab', description: 'Support ChromaLab or sponsor private RAW editing tools, photography practice, and color grading lessons for creators.' };

export default function SupportPage() {
  const { donation, contact } = supportConfig();
  return (
    <div className="site-frame max-w-[1000px] pt-12 md:pt-16">
      <p className="eyebrow mb-2">Support</p><h1 className="section-title">Support ChromaLab</h1>
      <p className="mt-3 max-w-2xl text-base text-fg-2">Help keep private RAW editing, color grading practice, and photography learning free for the next creator.</p>
      <div className="mt-7 grid gap-4 md:grid-cols-2">
        <section id="donate" className="grid scroll-mt-24 content-start justify-items-start gap-3 border border-line bg-panel p-5">
          <h2 className="text-xl font-medium">One-time donation</h2>
          <p className="text-fg-2">Help cover hosting, maintain the editor, and fund new practice material.</p>
          {donation ? <a href={donation} target="_blank" rel="noopener noreferrer" className={buttonVariants({ className: 'site-cta' })}>Donate <ArrowUpRight /></a>
            : <p className="text-sm text-fg-3">Donations are currently unavailable.</p>}
        </section>
        <section className="grid justify-items-start content-start gap-3 border border-line bg-panel p-5">
          <h2 className="text-xl font-medium">Advertise or sponsor</h2>
          <p className="text-fg-2">Reach photographers and learners with a labeled placement. Send your brand name, destination link, and one sentence about what you offer.</p>
          {contact ? <a href={`mailto:${contact}?subject=ChromaLab%20sponsorship%20inquiry`} className={buttonVariants({ variant: 'outline', className: 'site-cta' })}>Inquire about a placement <ArrowUpRight /></a>
            : <p className="text-sm text-fg-3">Add `CHROMALAB_SPONSOR_EMAIL` to enable sponsor inquiries.</p>}
        </section>
      </div>
      <section className="mt-10 border-y border-line py-8" aria-labelledby="sponsor-kit">
        <div className="max-w-2xl"><p className="eyebrow mb-2"><Sparkles size={14} /> Sponsor kit</p><h2 id="sponsor-kit" className="text-2xl font-medium">Reach people while they are learning and making.</h2><p className="mt-3 text-fg-2">ChromaLab sponsorships are small, labeled, and contextual. We do not interrupt the editor or sell private photo data. A partner can support a useful moment in the workflow instead of buying a noisy banner.</p></div>
        <div className="mt-7 grid gap-3 md:grid-cols-3">
          <article className="border border-line bg-panel p-5"><HeartHandshake className="text-accent" size={20} /><h3 className="mt-4 font-medium">Community supporter</h3><p className="mt-2 text-sm leading-6 text-fg-2">Support free hosting, sample RAW files, and new Academy lessons.</p><span className="mt-4 block text-xs text-fg-3">Donation acknowledgment</span></article>
          <article className="border border-line bg-panel p-5"><Megaphone className="text-accent" size={20} /><h3 className="mt-4 font-medium">Workflow sponsor</h3><p className="mt-2 text-sm leading-6 text-fg-2">A labeled placement on Home, Practice, or Support for photography-relevant products.</p><span className="mt-4 block text-xs text-fg-3">Contextual audience placement</span></article>
          <article className="border border-line bg-panel p-5"><BarChart3 className="text-accent" size={20} /><h3 className="mt-4 font-medium">Tool partner</h3><p className="mt-2 text-sm leading-6 text-fg-2">A focused placement beside photo utilities for services photographers already use.</p><span className="mt-4 block text-xs text-fg-3">Tools placement and reporting</span></article>
        </div>
      </section>
      <Suspense fallback={null}><SponsorPlacement placement="support" className="mt-8" /></Suspense>
      <section className="mt-9 border-t border-line pt-5" aria-labelledby="placements">
        <h2 id="placements" className="text-lg font-medium">Available placements</h2>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="font-medium">Home</dt><dd className="text-fg-2">Below the Studio workflow.</dd></div>
          <div><dt className="font-medium">Practice</dt><dd className="text-fg-2">After the exercises.</dd></div>
          <div><dt className="font-medium">Tools</dt><dd className="text-fg-2">Below the photo utilities.</dd></div>
          <div><dt className="font-medium">Support</dt><dd className="text-fg-2">Beside other ways to support ChromaLab.</dd></div>
        </dl>
      </section>
      <section className="mt-8 grid gap-4 border border-line bg-panel p-5 md:grid-cols-[auto_1fr] md:items-start">
        <ShieldCheck className="text-accent" size={22} />
        <div><h2 className="font-medium">Clear sponsorship standards</h2><p className="mt-2 text-sm leading-6 text-fg-2">Every placement is labeled as sponsored or advertising. We do not upload, inspect, or sell your photos, and active Pro users do not see sponsor placements.</p></div>
      </section>
      <Link href="/pricing" className={buttonVariants({ variant: 'link', className: 'mt-4 px-0' })}>Compare plans</Link>
    </div>
  );
}
