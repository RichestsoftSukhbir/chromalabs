import { ArrowUpRight } from 'lucide-react';
import { supportConfig } from '@/lib/site-support';

export function SponsorPlacement({ className = '' }: { className?: string }) {
  const { sponsor } = supportConfig();
  if (!sponsor) return null;
  return (
    <aside className={`flex flex-wrap items-center justify-between gap-3 border-y border-line py-4 ${className}`} aria-label="Sponsored placement">
      <div>
        <p className="eyebrow">Sponsored</p>
        <p className="mt-1 font-medium">{sponsor.name}</p>
        {sponsor.note && <p className="text-sm text-fg-2">{sponsor.note}</p>}
      </div>
      <a href={sponsor.url} rel="sponsored noopener noreferrer" target="_blank" className="btn btn-secondary">Visit sponsor <ArrowUpRight size={14} /></a>
    </aside>
  );
}
