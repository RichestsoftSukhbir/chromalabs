import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { Suspense } from 'react';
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
        <section id="donate" className="grid scroll-mt-24 content-start justify-items-start gap-3 border border-line bg-panel p-5">
          <h2 className="text-xl font-medium">One-time donation</h2>
          <p className="text-fg-2">Help cover hosting, maintain the editor, and fund new practice material.</p>
          {donation ? <a href={donation} target="_blank" rel="noopener noreferrer" className={buttonVariants({ className: 'site-cta' })}>Donate <ArrowUpRight /></a>
            : <p className="text-sm text-fg-3">Donations are currently unavailable.</p>}
        </section>
        <section className="grid justify-items-start content-start gap-3 border border-line bg-panel p-5">
          <h2 className="text-xl font-medium">Advertise or sponsor</h2>
          <p className="text-fg-2">Reach photographers and learners with a labeled placement. Send your brand name, destination link, and one sentence about what you offer.</p>
          {contact ? <a href={`mailto:${contact}?subject=ChromaLab%20sponsorship`} className={buttonVariants({ variant: 'outline', className: 'site-cta' })}>Inquire about a placement <ArrowUpRight /></a>
            : <p className="text-sm text-fg-3">Sponsorship inquiries are currently unavailable.</p>}
        </section>
      </div>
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
      <Link href="/pricing" className={buttonVariants({ variant: 'link', className: 'mt-4 px-0' })}>Compare plans</Link>
    </div>
  );
}
