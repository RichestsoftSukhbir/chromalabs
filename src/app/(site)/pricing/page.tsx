import type { Metadata } from 'next';
import { io } from 'next/cache';
import Link from 'next/link';
import { PLAN_COMPARISON } from '@/lib/billing/plans';
import { buttonVariants } from '@/components/ui/button';
import './pricing.css';
import { cookies } from 'next/headers';
import { Suspense } from 'react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { PricingPlans } from '@/components/site/PricingPlans';
import { ownerProAccess } from '@/lib/billing/access';
import { resolveSubscription } from '@/lib/billing/account';
import { ACCESS_COOKIE, billingConfig, billingStatus, isPro } from '@/lib/billing/stripe';
import { razorpayConfig, razorpayStatus, subscriptionFromCookie, isRazorpayActive } from '@/lib/billing/razorpay';

export const metadata: Metadata = { title: 'Plans & pricing', description: 'Compare ChromaLab Free and Pro. On-device AI cutouts and object select are free; Pro adds AI remove, AI lens blur, relight, fog and Smart Grade. Prices in Indian rupees.' };

const questions = [
  { question: 'Can I edit RAW and batch export on Free?', answer: 'Yes. The RAW editor, local Library, Compose layered editor, photo utilities, full-resolution exports, and manual batch export are included on Free.' },
  { question: 'Which AI tools are free?', answer: 'AI remove background with clean edges, AI object select, AI select subject, foreground and background, AI backgrounds, AI crop to subject, and AI masks in Develop are free. They run on your device; the model downloads once.' },
  { question: 'What does Pro add today?', answer: 'Pro adds AI remove, AI lens blur, AI relight and AI fog, content-aware fill, Smart Grade, sky replacement, skin smoothing, denoise, super zoom, saved export recipes, contact sheets, three downloadable Studio grades, and three advanced grading labs.' },
  { question: 'Are my photos uploaded for AI?', answer: 'No. Every AI tool runs in your browser. Only the model files are downloaded, once, and then cached by your browser.' },
  { question: 'When can I buy Creator?', answer: 'Creator is a planned tier for storefronts, analytics, client proofing, collaboration, and expanded storage. It does not have a checkout or release date yet.' },
  { question: 'Where is my work saved?', answer: 'Photos, edits, and Academy progress are stored on the device you use. Your Pro recovery code restores paid access on another browser.' },
  { question: 'How do I manage or cancel my subscription?', answer: 'Use Account and billing for the current Razorpay subscription flow, or restore with a recovery code. A ChromaLab account is optional.' },
];

export default function Pricing({ searchParams }: PageProps<'/pricing'>) {
  return (
    <div className="site-frame pricing-page">
      <p className="eyebrow mb-3">Plans</p>
      <h1 className="section-title">Choose your Studio plan.</h1>
      <p className="mt-4 max-w-2xl text-base text-fg-2">Develop RAW photos, work in layers, and use on-device AI cutouts and object select for free. Pro adds AI remove, AI lens blur, relight and fog, Smart Grade, reusable delivery settings, contact sheets, and advanced grading labs. Prices are in INR.</p>
      <Suspense fallback={<PricingPlans />}>
        <Plans searchParams={searchParams} />
      </Suspense>
      <section className="mt-14">
        <h2 className="mb-4 text-2xl font-medium">Compare the tools</h2>
        <div className="pricing-table-wrap" role="region" aria-label="Plan comparison" tabIndex={0}>
          <table className="pricing-table">
            <thead><tr><th scope="col">Workflow</th><th scope="col">Free</th><th scope="col">Pro</th><th scope="col">Creator · planned</th></tr></thead>
            <tbody>{PLAN_COMPARISON.map(({ feature, free, pro, creator }) => <tr key={feature}><th scope="row">{feature}</th><td>{free}</td><td>{pro}</td><td>{creator}</td></tr>)}</tbody>
          </table>
        </div>
      </section>
      <section className="pricing-delivery">
        <div><h2 className="text-2xl font-medium">Set up common deliveries in one step.</h2><p className="mt-2 text-fg-2">Pro profiles work in single-photo and batch export. Start with a profile or save your own format, sizing, watermark, and metadata settings for repeat work. In Library, select up to 36 edits to export a numbered JPEG contact sheet.</p></div>
        <ul>
          <li><strong>Client proof</strong><span>1,600 px JPEG, gentle screen sharpening</span></li>
          <li><strong>Portfolio web</strong><span>2,560 px WebP, standard screen sharpening</span></li>
          <li><strong>Print handoff</strong><span>Full-resolution TIFF with sharpening left to the print workflow</span></li>
        </ul>
      </section>
      <section id="creator" className="pricing-delivery pricing-roadmap">
        <div><p className="eyebrow mb-2">Planned</p><h2 className="text-2xl font-medium">Creator</h2><p className="mt-2 text-fg-2">A workspace for photographers and preset makers who deliver work to clients or sell their looks.</p></div>
        <ul>
          <li><strong>Sell your looks</strong><span>List presets in a storefront and track sales and engagement.</span></li>
          <li><strong>Review work with clients</strong><span>Share proofs, collect feedback, and collaborate on a project.</span></li>
          <li><strong>Keep projects available across devices</strong><span>Expanded cloud storage is planned for Creator.</span></li>
        </ul>
      </section>
      <section className="mt-14 max-w-2xl">
        <h2 className="mb-3 text-xl font-medium">Plan questions</h2>
        <Accordion>
          {questions.map(({ question, answer }) => <AccordionItem value={question} key={question}><AccordionTrigger className="py-4">{question}</AccordionTrigger><AccordionContent className="text-fg-2">{answer}</AccordionContent></AccordionItem>)}
        </Accordion>
      </section>
      <div className="mt-10 flex flex-wrap gap-2 border-t border-line pt-5"><Link href="/account" className={buttonVariants({ variant: 'outline', className: 'site-cta' })}>Manage billing as a guest</Link><Link href="/editor" className={buttonVariants({ className: 'site-cta' })}>Open Studio free</Link></div>
    </div>
  );
}

async function Plans({ searchParams }: { searchParams: PageProps<'/pricing'>['searchParams'] }) {
  await io();
  const query = await searchParams;
  const config = billingConfig();
  const razorpay = razorpayConfig();
  const razorpaySetup = razorpayStatus();
  const cookieJar = await cookies();
  const cookie = config ? cookieJar.get(ACCESS_COOKIE)?.value : undefined;
  const subscription = config ? await resolveSubscription(config, cookie).catch(() => null) : null;
  const razorpaySubscription = razorpay ? await subscriptionFromCookie(cookieJar.get(ACCESS_COOKIE)?.value, razorpay).catch(() => null) : null;
  const razorpaySelected = !!razorpay || razorpaySetup.missing.some((name) => name.startsWith('RAZORPAY_'));
  const provider = razorpaySelected ? 'razorpay' : 'stripe';
  const setup = razorpaySelected ? razorpaySetup.missing : billingStatus().missing;
  const billingMessages = {
    canceled: 'Checkout was canceled.',
    'adfree-activated': 'Your 7-day ad-free pass is active.',
    unavailable: 'Billing is temporarily unavailable.',
    'invalid-code': 'That recovery code could not restore an active Pro subscription.',
  };
  const message = Object.entries(billingMessages).find(([key]) => key === query.billing)?.[1];
  return <PricingPlans billingProvider={provider} checkout={razorpay ? { month: true, year: true } : { month: !!config?.prices.month, year: !!config?.prices.year }} billingSetup={setup} ownerAccess={await ownerProAccess()} adFreeCheckout={!!config?.adFreePriceId}
    canRestore={!!config?.entitledPriceIds.length} subscribed={!!(razorpaySubscription ? isRazorpayActive(razorpaySubscription) : subscription && config && isPro(subscription, config))}
    canManage={!!subscription && !['canceled', 'incomplete_expired'].includes(subscription.status)} message={message} />;
}
