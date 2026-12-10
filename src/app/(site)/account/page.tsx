import type { Metadata } from 'next';
import { io } from 'next/cache';
import Image from 'next/image';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { Suspense } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { AccountForm } from '@/components/site/AccountForm';
import { authConfig } from '@/lib/auth/config';
import { currentUser } from '@/lib/auth/server';
import { ownerProAccess } from '@/lib/billing/access';
import { accountSubscription, billingLinkConfigured, hostedBillingPortal, resolveSubscription } from '@/lib/billing/account';
import { ACCESS_COOKIE, billingConfig, findSubscription, isPro } from '@/lib/billing/stripe';
import './account.css';
import { ArrowRight, CreditCard, UserRound } from 'lucide-react';
import { isRazorpayActive, razorpayConfig, subscriptionFromCookie } from '@/lib/billing/razorpay';

export const metadata: Metadata = { title: 'Account and billing', robots: { index: false } };

export default function AccountPage({ searchParams }: PageProps<'/account'>) {
  return (
    <div className="site-frame account-page">
      <header className="account-header">
        <div><h1 className="section-title">Account &amp; billing</h1><p>Sign in to ChromaLab or manage your Pro subscription.</p></div>
        <Link href="/editor" className={buttonVariants({ variant: 'outline', className: 'site-cta' })}>Open Studio as a guest <ArrowRight /></Link>
      </header>
      <Suspense fallback={<p role="status" className="account-loading">Loading account…</p>}><AccountPanel searchParams={searchParams} /></Suspense>
    </div>
  );
}

async function AccountPanel({ searchParams }: { searchParams: PageProps<'/account'>['searchParams'] }) {
  await io();
  const query = await searchParams;
  const auth = authConfig();
  const config = billingConfig();
  const razorpay = razorpayConfig();
  const [user, ownerAccess] = await Promise.all([currentUser(), ownerProAccess()]);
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
        : user ? <section className="account-form" aria-labelledby="account-profile-title">
        <div className="account-panel-heading"><span className="account-panel-icon"><UserRound aria-hidden="true" size={20} /></span><div><h2 id="account-profile-title">Your profile</h2><p>Signed in as <strong>{user.email}</strong></p></div></div>
        {query.auth === 'password-updated' && <p role="status" className="text-sm text-fg-2">Your password has been updated.</p>}
        <p className="text-sm text-fg-3">Photos, edits, and Academy progress stay on this device.</p>
        <form method="post" action="/api/auth/logout"><Button type="submit" variant="outline">Sign out</Button></form>
      </section> : auth?.methods.length ? <AccountForm failed={query.auth === 'failed'} start={query.mode === 'signup' ? 'signup' : 'signin'} methods={auth.methods} />
        : <section className="account-form"><h2>Account setup is pending</h2><p className="text-fg-2">You can still import, edit, export, and use the Academy as a guest.</p>
          {process.env.NODE_ENV === 'development' && <p className="text-sm text-fg-2">Set the app URL, Supabase project URL, and publishable key in the workspace root’s .env.local file, then restart the dev server. See .env.example for the variable names.</p>}</section>}

      <aside className="account-aside">
        <div className="account-photo" aria-hidden="true"><Image src="/samples/aerial-lake.jpg" alt="" fill sizes="(max-width: 760px) 1px, (max-width: 1100px) 38vw, 400px" /></div>
        <section className="account-billing" aria-labelledby="account-billing-title">
        <div className="account-panel-heading"><span className="account-panel-icon"><CreditCard aria-hidden="true" size={20} /></span><h2 id="account-billing-title">{ownerAccess ? 'Owner Pro access' : active ? 'ChromaLab Pro' : 'Guest billing'}</h2></div>
        {message && <p role="status" className="text-fg-2">{message}</p>}
        {ownerAccess ? <p className="text-fg-2">Your signed-in account includes Pro tools and ad-free public pages.</p> : active ? <p className="text-fg-2">{razorpay ? 'Your Razorpay Pro subscription is active in this browser.' : linked?.id === subscription?.id ? 'Your Pro subscription is linked to your account.' : 'Pro is available in this browser. Keep a copy of your recovery code.'}</p>
          : <p className="text-fg-2">{hosted ? "Use the email from checkout in Stripe’s billing portal to view invoices or cancel." : "You can manage billing from the browser you used at checkout."} A recovery code restores Pro access on this browser.</p>}
        {linkable && <form method="post" action="/api/billing/link"><Button type="submit">Link this Pro purchase</Button></form>}
        {subscription && !['canceled', 'incomplete_expired'].includes(subscription.status) && <form method="post" action="/api/billing/portal"><Button type="submit" variant="outline">Manage subscription</Button></form>}
        {active && <form method="post" action="/api/billing/recovery"><Button type="submit" variant="outline">Download recovery code</Button></form>}
        {hosted && <a href={hosted} className={buttonVariants({ variant: 'outline', className: 'self-start' })}>Manage billing by email</a>}
        {ownerAccess && <Link href="/labs" className="account-link">Open Pro labs and presets <ArrowRight aria-hidden="true" size={15} /></Link>}
        <Link href="/pricing" className="account-link">Plans and recovery <ArrowRight aria-hidden="true" size={15} /></Link>
        </section>
      </aside>
    </div>
  );
}
