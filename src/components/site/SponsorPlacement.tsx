import { ArrowUpRight } from 'lucide-react';
import { supportConfig, type Placement } from '@/lib/site-support';
import { buttonVariants } from '@/components/ui/button';

export function SponsorPlacement({ placement, className = '' }: { placement: Placement; className?: string }) {
  const { sponsor, ad } = supportConfig();
  const campaigns = [
    { label: 'Sponsored', action: 'Visit sponsor', campaign: sponsor },
    { label: 'Advertisement', action: 'Visit advertiser', campaign: ad },
  ].filter(({ campaign }) => campaign?.slots.includes(placement));

  if (!campaigns.length) return null;

  return (
    <div className={`grid grid-cols-1 gap-3 sm:[grid-template-columns:repeat(auto-fit,minmax(min(100%,17rem),1fr))] ${className}`}>
      {campaigns.map(({ label, action, campaign }) => campaign && (
        <aside key={label} className="flex flex-wrap items-center justify-between gap-4 border border-line bg-panel p-4 sm:p-5" aria-label={label}>
          <div className="min-w-0">
            <p className="eyebrow">{label}</p>
            <p className="mt-1 wrap-anywhere font-medium">{campaign.name}</p>
            {campaign.note && <p className="mt-1 wrap-anywhere text-sm text-fg-2">{campaign.note}</p>}
          </div>
          <a href={campaign.url} rel="sponsored noopener noreferrer" target="_blank" className={buttonVariants({ variant: 'outline' })}>
            {action} <ArrowUpRight size={14} />
          </a>
        </aside>
      ))}
    </div>
  );
}
