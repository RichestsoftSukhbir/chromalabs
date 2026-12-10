'use client';

import Link from 'next/link';
import { useId, useRef, useState } from 'react';
import { Input } from '@base-ui/react/input';
import { AppModal } from '@/components/ui/AppModal';
import { ArrowRight, Check, ShieldMinus } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { ANNUAL_SAVINGS, CREATOR_FEATURES, CREATOR_MONTHLY_RUPEES, FREE_FEATURES, formatINR, PRICES, PRO_FEATURES, type BillingInterval } from '@/lib/billing/plans';

export function PricingPlans({ checkout, billingProvider = 'stripe', billingSetup = [], adFreeCheckout = false, canRestore = false, subscribed = false, canManage = false, ownerAccess = false, message }: {
  checkout?: Record<BillingInterval, boolean>;
  billingProvider?: 'stripe' | 'razorpay';
  billingSetup?: string[];
  adFreeCheckout?: boolean;
  canRestore?: boolean;
  subscribed?: boolean;
  canManage?: boolean;
  ownerAccess?: boolean;
  message?: string;
}) {
  const [interval, setInterval] = useState<BillingInterval>('month');
  const price = PRICES[interval];
  return (
    <>
      {message && <p role="status" className="my-3 border border-line bg-panel px-4 py-3 text-sm text-fg-2">{message}</p>}
      {billingSetup.length > 0 && <div role="status" className="my-3 border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-fg-2"><strong className="text-fg">Checkout is not connected yet.</strong> Add the {billingProvider === 'razorpay' ? 'Razorpay credentials, plan IDs, and ChromaLab billing secret' : 'Stripe test credentials and Price IDs'} to <code>.env.local</code>, then restart the dev server. Missing: {billingSetup.join(', ')}.</div>}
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
      <div className="pricing-grid">
        <Card className="pricing-plan">
          <div className="pricing-plan-heading"><h2>Free</h2><p>Import, develop, and export photos in your browser.</p></div>
          <div className="pricing-plan-price"><PlanAmount rupees={0} suffix="free to use" /></div>
          <FeatureList features={FREE_FEATURES} />
          <div className="pricing-plan-actions"><Link href="/editor" className={buttonVariants({ variant: 'outline', className: 'site-cta' })}>Open Studio free <ArrowRight /></Link></div>
        </Card>
        <Card className="pricing-plan pricing-plan-pro">
          <div className="pricing-plan-heading"><h2>Pro</h2><p>Repeatable delivery settings, more looks, and advanced grading projects.</p></div>
          <div className="pricing-plan-price" aria-live="polite">
            <PlanAmount rupees={price.rupees} suffix={price.suffix} />
            {interval === 'year' && <p className="pricing-note">Billed annually in one payment.</p>}
          </div>
          <FeatureList features={['Everything in Free', ...PRO_FEATURES]} />
          <div className="pricing-plan-actions">
            {(subscribed || ownerAccess) && <Link href="/labs" className={buttonVariants({ className: 'site-cta' })}>Open Pro labs and presets <ArrowRight /></Link>}
            {canManage ? <form method="post" action="/api/billing/portal"><Button type="submit" variant="outline" className="site-cta">Manage subscription</Button></form>
              : ownerAccess ? <p className="pricing-note">Included with your owner account.</p>
              : checkout?.[interval] ? billingProvider === 'razorpay' ? <RazorpayButton interval={interval} priceLabel={price.label} /> : <form method="post" action="/api/billing/checkout">
                <input type="hidden" name="interval" value={interval} /><Button type="submit" className="site-cta">Subscribe {price.label.toLowerCase()} <ArrowRight /></Button>
              </form>
                : <div><Link href="/labs" className={buttonVariants({ variant: 'outline', className: 'site-cta' })}>Preview Pro <ArrowRight /></Link><p className="pricing-note mt-2">{checkout?.month || checkout?.year ? `${price.label} checkout is currently unavailable.` : 'Pro checkout is currently unavailable.'}</p></div>}
          </div>
        </Card>
        <Card className="pricing-plan pricing-plan-creator">
          <div className="pricing-plan-heading"><h2>Creator <span>Planned</span></h2><p>Sell looks, share proofs, and work with clients.</p></div>
          <div className="pricing-plan-price"><PlanAmount rupees={CREATOR_MONTHLY_RUPEES} suffix="/ month" /><p className="pricing-note">Proposed monthly price.</p></div>
          <FeatureList features={['Everything in Pro', ...CREATOR_FEATURES]} planned />
          <div className="pricing-plan-actions"><a href="#creator" className={buttonVariants({ variant: 'outline', className: 'site-cta' })}>Explore the Creator plan <ArrowRight /></a></div>
        </Card>
      </div>
      <section className="pricing-pass" aria-labelledby="pricing-pass-title">
        <div className="pricing-pass-heading">
          <ShieldMinus aria-hidden="true" size={21} />
          <div><h2 id="pricing-pass-title">7-day ad-free pass</h2><p>Hide ads on public pages for a week without a Pro subscription.</p></div>
        </div>
        {ownerAccess ? <span className="pricing-pass-status">Included with your account</span> : adFreeCheckout ? <form method="post" action="/api/billing/adfree-checkout"><Button type="submit" variant="outline" className="site-cta">Get 7 days ad-free</Button></form> : <span className="pricing-pass-status">Temporarily unavailable</span>}
      </section>
      {canRestore && (!ownerAccess || subscribed) && <div className="mt-5 border border-line bg-panel px-4 py-3 text-sm text-fg-2">
        {subscribed ? <form action="/api/billing/recovery" method="post" className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="outline">Download recovery code</Button>
          <p>Keep this code private so you can restore Pro on another device.</p>
        </form> : <RestoreSubscription />}
      </div>}
    </>
  );
}

function RazorpayButton({ interval, priceLabel }: { interval: BillingInterval; priceLabel: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function start() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/razorpay/checkout', { method: 'POST', body: new URLSearchParams({ interval }) });
      const result = await response.json() as { keyId?: string; subscriptionId?: string; name?: string; description?: string; error?: string };
      if (!response.ok || !result.keyId || !result.subscriptionId) throw new Error(result.error || 'Could not start Razorpay checkout.');
      await loadRazorpayScript();
      const Razorpay = (window as Window & { Razorpay?: new (options: Record<string, unknown>) => { open: () => void } }).Razorpay;
      if (!Razorpay) throw new Error('Razorpay checkout could not load.');
      const checkout = new Razorpay({ key: result.keyId, subscription_id: result.subscriptionId, name: result.name, description: result.description, theme: { color: '#d5ff54' }, handler: async (payment: Record<string, string>) => {
        const verified = await fetch('/api/razorpay/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payment) });
        const verification = await verified.json() as { redirect?: string; error?: string };
        if (!verified.ok) throw new Error(verification.error || 'Payment verification failed.');
        window.location.assign(verification.redirect || '/account?billing=activated');
      }, modal: { ondismiss: () => setBusy(false) } });
      checkout.open();
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not start checkout.'); setBusy(false); }
  }

  return <div><Button type="button" className="site-cta" onClick={() => void start()} disabled={busy}>{busy ? 'Opening checkout…' : `Subscribe ${priceLabel.toLowerCase()}`} <ArrowRight /></Button>{error && <p className="pricing-note mt-2" role="alert">{error}</p>}</div>;
}

function loadRazorpayScript() {
  if (typeof window !== 'undefined' && (window as Window & { Razorpay?: unknown }).Razorpay) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'; script.async = true;
    script.onload = () => resolve(); script.onerror = () => reject(new Error('Razorpay checkout could not load.'));
    document.body.appendChild(script);
  });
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
