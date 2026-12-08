import type { Metadata } from 'next';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { Suspense } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { AccountForm } from '@/components/site/AccountForm';
import { authConfig } from '@/lib/auth/config';
import { currentUser } from '@/lib/auth/server';
import { accountSubscription, billingLinkConfigured, hostedBillingPortal, resolveSubscription } from '@/lib/billing/account';
import { ACCESS_COOKIE, billingConfig, findSubscription, isPro } from '@/lib/billing/stripe';
import './account.css';
import { Camera, LockKeyhole, Sparkles } from 'lucide-react';
import { isRazorpayActive, razorpayConfig, subscriptionFromCookie } from '@/lib/billing/razorpay';

export const metadata: Metadata = { title: 'Account and billing', robots: { index: false } };

export default function AccountPage({ searchParams }: PageProps<'/account'>) {
  return (
    <div className="site-frame account-page">
      <header className="account-hero"><div><p className="eyebrow"><Sparkles size={14} /> ChromaLab workspace</p><h1 className="section-title mt-2">Your edits. Your learning. One quiet place.</h1>
        <p className="mt-3 max-w-xl text-base text-fg-2">Create a free ChromaLab account to connect your Pro billing, recover access on another browser, and keep your color-grading progress close at hand.</p></div><div className="account-hero-art" aria-hidden="true"><Camera size={34} /><span>RAW → recipe → print</span></div></header>
      <Suspense fallback={<p className="mt-6 text-fg-2">Loading account…</p>}><AccountPanel searchParams={searchParams} /></Suspense>
    </div>
  );
}

async function AccountPanel({ searchParams }: { searchParams: PageProps<'/account'>['searchParams'] }) {
  const query = await searchParams;
  const auth = authConfig();
  const config = billingConfig();
  const razorpay = razorpayConfig();
  const user = await currentUser();
  const credential = (await cookies()).get(ACCESS_COOKIE)?.value;
  const [linked, subscription, guest] = await Promise.all([
    config && user ? accountSubscription(config, user.id).catch(() => null) : null,
    config ? resolveSubscription(config, credential).catch(() => null) : null,
    config && user ? findSubscription(config, credential).catch(() => null) : null,
  ]);
  const razorpaySubscription = razorpay ? await subscriptionFromCookie(credential, razorpay).catch(() => null) : null;
  const active = razorpay ? isRazorpayActive(razorpaySubscription) : !!(subscription && config && isPro(subscription, config));
  const linkable = !!(user && config && guest && guest.id !== linked?.id && isPro(guest, config) && billingLinkConfigured());
  const hosted = hostedBillingPortal();
  const statuses: Record<string, string> = {
    linked: 'Your Pro purchase is now linked to this account.',
    'link-failed': 'The purchase could not be linked. You can still use its recovery code or manage it through Stripe.',
    'no-purchase': 'Restore Pro using your recovery code before linking it to an account.',
  };
  const message = typeof query.billing === 'string' && Object.hasOwn(statuses, query.billing) ? statuses[query.billing] : '';

  return (
    <div className="account-grid" data-clarity-mask="True">
      {user && query.mode === 'new-password' && auth?.methods.includes('email')
        ? <AccountForm start="new-password" methods={auth.methods} />
        : user ? <section className="account-form">
        <p className="eyebrow">Workspace unlocked</p><h2>Signed in</h2><p className="break-all text-fg-2">{user.email}</p>
        {query.auth === 'password-updated' && <p role="status" className="text-sm text-fg-2">Your password has been updated.</p>}
        <p className="text-sm text-fg-3">Photos, edits, and Academy progress stay on this device.</p>
        <form method="post" action="/api/auth/logout"><Button type="submit" variant="outline">Sign out</Button></form>
      </section> : auth?.methods.length ? <AccountForm failed={query.auth === 'failed'} start={query.mode === 'signup' ? 'signup' : 'signin'} methods={auth.methods} />
        : <section className="account-form"><h2>Account setup is pending</h2><p className="text-fg-2">You can still import, edit, export, and use the Academy as a guest.</p>
          {process.env.NODE_ENV === 'development' && <p className="text-sm text-fg-3">Set the app URL, Supabase project URL, and publishable key in the workspace root’s .env.local file, then restart the dev server. See .env.example for the variable names.</p>}<Link href="/editor" className={buttonVariants({ variant: 'outline', className: 'self-start' })}>Open Studio as a guest</Link></section>}

      <section className="account-form">
        <p className="eyebrow"><LockKeyhole size={14} /> Billing access</p><h2>{active ? 'ChromaLab Pro' : 'Guest billing'}</h2>
        {message && <p role="status" className="text-fg-2">{message}</p>}
        {active ? <p className="text-fg-2">{razorpay ? 'Your Razorpay Pro subscription is active in this browser.' : linked?.id === subscription?.id ? 'Your Pro subscription is linked to your account.' : 'Pro is available in this browser. Keep a copy of your recovery code.'}</p>
          : <p className="text-fg-2">{hosted ? "Use the email from checkout in Stripe’s billing portal to view invoices or cancel." : "You can manage billing from the browser you used at checkout."} A recovery code restores Pro access on this browser.</p>}
        {linkable && <form method="post" action="/api/billing/link"><Button type="submit">Link this Pro purchase</Button></form>}
        {subscription && !['canceled', 'incomplete_expired'].includes(subscription.status) && <form method="post" action="/api/billing/portal"><Button type="submit" variant="outline">Manage subscription</Button></form>}
        {active && <form method="post" action="/api/billing/recovery"><Button type="submit" variant="outline">Download recovery code</Button></form>}
        {hosted && <a href={hosted} className={buttonVariants({ variant: 'outline', className: 'self-start' })}>Manage billing by email</a>}
        <Link href="/pricing" className={buttonVariants({ variant: 'link', className: 'self-start px-0' })}>Plans and recovery</Link>
      </section>
    </div>
  );
}
