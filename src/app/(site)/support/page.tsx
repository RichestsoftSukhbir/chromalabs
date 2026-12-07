import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { SponsorPlacement } from '@/components/site/SponsorPlacement';
import { supportConfig } from '@/lib/site-support';

export const metadata: Metadata = { title: 'Support ChromaLab', description: 'Help support the free ChromaLab Studio, Academy, and editing challenges.' };

export default function SupportPage() {
  const { donation, contact } = supportConfig();
  return (
    <div className="site-frame max-w-[1000px] pt-12 md:pt-16">
      <p className="eyebrow mb-2">Support</p><h1 className="section-title">Support ChromaLab</h1>
      <p className="mt-3 max-w-xl text-base text-fg-2">Help fund the free Studio, sample photos, and new Academy lessons.</p>
      <div className="mt-7 grid gap-4 md:grid-cols-2">
        <section className="grid justify-items-start content-start gap-3 border border-line bg-panel p-5">
          <h2 className="text-xl font-medium">One-time donation</h2>
          <p className="text-fg-2">Make a contribution without buying a plan.</p>
          {donation ? <a href={donation} target="_blank" rel="noopener noreferrer" className={buttonVariants({ className: 'site-cta' })}>Donate <ArrowUpRight /></a>
            : <p className="text-sm text-fg-3">Donations are currently unavailable.</p>}
        </section>
        <section className="grid justify-items-start content-start gap-3 border border-line bg-panel p-5">
          <h2 className="text-xl font-medium">Sponsor a placement</h2>
          <p className="text-fg-2">Sponsor placements are labeled and appear on the homepage and Practice page. Editing and export screens stay ad-free.</p>
          {contact ? <a href={`mailto:${contact}?subject=ChromaLab%20sponsorship`} className={buttonVariants({ variant: 'outline', className: 'site-cta' })}>Ask about sponsorship <ArrowUpRight /></a>
            : <p className="text-sm text-fg-3">Sponsorship inquiries are currently unavailable.</p>}
        </section>
      </div>
      <SponsorPlacement className="mt-8" />
      <Link href="/pricing" className={buttonVariants({ variant: 'link', className: 'mt-4 px-0' })}>Compare plans</Link>
    </div>
  );
}
