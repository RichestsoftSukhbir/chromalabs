import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ShieldCheck } from 'lucide-react';
import { SponsorPlacement } from '@/components/site/SponsorPlacement';
import { ToolsDirectory } from '@/components/site/ToolsDirectory';

export const metadata: Metadata = {
  title: 'Free Online Image and PDF Tools',
  description: 'Compress and resize images, convert JPG, PNG, WebP and RAW, inspect color and exposure, and edit PDF pages. Work locally in your browser.',
  alternates: { canonical: '/tools' },
};

export default function ToolsPage() {
  return (
    <div className="site-frame tools-page">
      <header className="tools-header">
        <div>
          <h1 className="section-title">Image &amp; PDF tools</h1>
          <p>Convert photos and graphics, compare image previews, and organize or export PDF pages.</p>
        </div>
        <p className="tools-privacy"><ShieldCheck aria-hidden="true" size={17} /> Files stay on this device</p>
      </header>
      <ToolsDirectory />
      <div className="tools-sponsor"><Suspense fallback={null}><SponsorPlacement placement="tools" /></Suspense></div>
    </div>
  );
}
