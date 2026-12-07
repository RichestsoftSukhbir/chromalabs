'use client';

import Link from 'next/link';
import { useId, useRef, useState } from 'react';
import { Input } from '@base-ui/react/input';
import { AppModal } from '@/components/ui/AppModal';
import { ArrowRight, Check } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { ANNUAL_SAVINGS, CREATOR_FEATURES, CREATOR_MONTHLY_RUPEES, FREE_FEATURES, formatINR, PRICES, PRO_FEATURES, type BillingInterval } from '@/lib/billing/plans';

export function PricingPlans({ checkout, billingSetup = [], adFreeCheckout = false, canRestore = false, subscribed = false, canManage = false, message }: {
  checkout?: Record<BillingInterval, boolean>;
  billingSetup?: string[];
  adFreeCheckout?: boolean;
  canRestore?: boolean;
  subscribed?: boolean;
  canManage?: boolean;
  message?: string;
}) {
  const [interval, setInterval] = useState<BillingInterval>('month');
  const price = PRICES[interval];
  return (
    <>
      {message && <p role="status" className="my-3 border border-line bg-panel px-4 py-3 text-sm text-fg-2">{message}</p>}
      {billingSetup.length > 0 && <div role="status" className="my-3 border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-fg-2"><strong className="text-fg">Checkout is not connected yet.</strong> Add the Stripe test credentials and Price IDs to <code>.env.local</code>, then restart the dev server. Missing: {billingSetup.join(', ')}.</div>}
      <div className="pricing-period">
        <ToggleGroup aria-label="Pro billing interval" value={[interval]} onValueChange={(values) => {
          const next = values[0];
          if (next === 'month' || next === 'year') setInterval(next);
        }} spacing={0} variant="outline">
          <ToggleGroupItem value="month" className="data-pressed:bg-primary data-pressed:text-primary-foreground">Monthly</ToggleGroupItem>
          <ToggleGroupItem value="year" className="data-pressed:bg-primary data-pressed:text-primary-foreground">Annual</ToggleGroupItem>
        </ToggleGroup>
        <p>Save {formatINR(ANNUAL_SAVINGS)} with annual Pro.</p>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border border-line bg-panel px-4 py-3 text-sm text-fg-2">
        <span><strong className="text-fg">Ad-free pass</strong> · remove public-page ads for 7 days without subscribing to Pro.</span>
        {adFreeCheckout ? <form method="post" action="/api/billing/adfree-checkout"><Button type="submit" variant="outline">Get 7 days ad-free</Button></form> : <span className="pricing-note">Temporarily unavailable</span>}
      </div>
      <div className="pricing-grid">
        <Card className="pricing-plan">
          <div className="pricing-plan-heading"><h2>Free</h2><p>Import, develop, and export photos in your browser.</p></div>
          <PlanAmount rupees={0} suffix="free to use" />
          <FeatureList features={FREE_FEATURES} />
          <div className="pricing-plan-actions"><Link href="/editor" className={buttonVariants({ variant: 'outline', className: 'site-cta' })}>Open Studio free <ArrowRight /></Link></div>
        </Card>
        <Card className="pricing-plan pricing-plan-pro">
          <div className="pricing-plan-heading"><h2>Pro</h2><p>Repeatable delivery settings, more looks, and advanced grading projects.</p></div>
          <div aria-live="polite">
            <PlanAmount rupees={price.rupees} suffix={price.suffix} />
            {interval === 'year' && <p className="pricing-note">Billed annually in one payment.</p>}
          </div>
          <FeatureList features={['Everything in Free', ...PRO_FEATURES]} />
          <div className="pricing-plan-actions">
            {subscribed && <Link href="/labs" className={buttonVariants({ className: 'site-cta' })}>Open Pro labs and presets <ArrowRight /></Link>}
            {canManage ? <form method="post" action="/api/billing/portal"><Button type="submit" variant="outline" className="site-cta">Manage subscription</Button></form>
              : checkout?.[interval] ? <form method="post" action="/api/billing/checkout">
                <input type="hidden" name="interval" value={interval} />
                <Button type="submit" className="site-cta">Subscribe {price.label.toLowerCase()} <ArrowRight /></Button>
              </form>
                : <div><Link href="/labs" className={buttonVariants({ variant: 'outline', className: 'site-cta' })}>Preview Pro <ArrowRight /></Link><p className="pricing-note mt-2">{checkout?.month || checkout?.year ? `${price.label} checkout is currently unavailable.` : 'Pro checkout is currently unavailable.'}</p></div>}
          </div>
        </Card>
        <Card className="pricing-plan pricing-plan-creator">
          <div className="pricing-plan-heading"><h2>Creator <span>Planned</span></h2><p>Sell looks, share proofs, and work with clients.</p></div>
          <div><PlanAmount rupees={CREATOR_MONTHLY_RUPEES} suffix="/ month" /><p className="pricing-note">Proposed monthly price.</p></div>
          <FeatureList features={['Everything in Pro', ...CREATOR_FEATURES]} planned />
          <div className="pricing-plan-actions"><a href="#creator" className={buttonVariants({ variant: 'outline', className: 'site-cta' })}>Explore the Creator plan <ArrowRight /></a></div>
        </Card>
      </div>
      {canRestore && <div className="mt-5 border border-line bg-panel px-4 py-3 text-sm text-fg-2">
        {subscribed ? <form action="/api/billing/recovery" method="post" className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="outline">Download recovery code</Button>
          <p>Keep this code private so you can restore Pro on another device.</p>
        </form> : <RestoreSubscription />}
      </div>}
    </>
  );
}

function PlanAmount({ rupees, suffix }: { rupees: number; suffix: string }) {
  return <p className="pricing-amount">{formatINR(rupees)} <span>{suffix}</span></p>;
}

function RestoreSubscription() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLElement>(null);
  const id = useId();
  const close = () => { setOpen(false); setError(''); };

  return (
    <>
      <Button ref={trigger} type="button" variant="outline" aria-haspopup="dialog" onClick={() => setOpen(true)}>Restore Pro with a recovery code</Button>
      <AppModal open={open} onClose={close} heading="Restore Pro access" initialFocus={input} returnFocus={trigger}
        description="Enter the recovery code you saved after subscribing.">
        <form action="/api/billing/restore" method="post" className="app-modal-form" noValidate onSubmit={(event) => {
          const code = new FormData(event.currentTarget).get('code');
          if (typeof code === 'string' && code.trim()) return;
          event.preventDefault();
          setError('Enter a recovery code.');
          input.current?.focus();
        }}>
          <label className="app-modal-field" htmlFor={id}>Recovery code
            <Input ref={input} id={id} name="code" type="password" autoComplete="off" maxLength={160}
              className="app-text-input" aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined}
              onValueChange={() => { if (error) setError(''); }} />
          </label>
          {error && <p className="app-field-error" id={`${id}-error`} role="alert">{error}</p>}
          <footer className="app-modal-actions">
            <Button type="button" variant="outline" onClick={close}>Cancel</Button>
            <Button type="submit">Restore access</Button>
          </footer>
        </form>
      </AppModal>
    </>
  );
}

function FeatureList({ features, planned = false }: { features: string[]; planned?: boolean }) {
  return (
    <ul className="grid flex-1 content-start gap-2 text-fg-2">
      {features.map((feature) => <li key={feature} className="flex items-center gap-2">{planned ? <span aria-hidden="true" className="pricing-planned-dot" /> : <Check size={15} className="shrink-0 text-primary" />}{feature}</li>)}
    </ul>
  );
}
