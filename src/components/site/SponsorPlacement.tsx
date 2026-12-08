import { ArrowUpRight } from 'lucide-react';
import { supportConfig, type Placement } from '@/lib/site-support';
import { buttonVariants } from '@/components/ui/button';
import { cookies } from 'next/headers';
import { ACCESS_COOKIE, AD_FREE_COOKIE, adFreeUntil, billingConfig, isPro } from '@/lib/billing/stripe';
import { resolveSubscription } from '@/lib/billing/account';
import { isRazorpayActive, razorpayConfig, subscriptionFromCookie } from '@/lib/billing/razorpay';

export async function SponsorPlacement({ placement, className = '' }: { placement: Placement; className?: string }) {
  const config = billingConfig();
  const razorpay = razorpayConfig();
  const cookieJar = await cookies();
  const subscription = config ? await resolveSubscription(config, cookieJar.get(ACCESS_COOKIE)?.value).catch(() => null) : null;
  const razorpaySubscription = razorpay ? await subscriptionFromCookie(cookieJar.get(ACCESS_COOKIE)?.value, razorpay).catch(() => null) : null;
  const adFree = isRazorpayActive(razorpaySubscription) || !!(subscription && isPro(subscription, config!)) || !!(config && adFreeUntil(cookieJar.get(AD_FREE_COOKIE)?.value, config.secret));
  if (adFree) return null;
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
            <div className="flex items-center gap-3">{campaign.logo && <img src={campaign.logo} alt="" className="size-9 rounded-lg border border-line object-contain bg-white p-1" />}<div><p className="eyebrow">{label}</p><p className="mt-1 wrap-anywhere font-medium">{campaign.name}</p></div></div>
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
