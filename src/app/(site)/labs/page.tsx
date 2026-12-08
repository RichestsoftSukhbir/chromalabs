import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { Suspense } from 'react';
import { ArrowRight, Download, LockKeyhole } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { GradePreview } from '@/components/site/GradePreview';
import { LABS } from '@/lib/billing/labs';
import { resolveSubscription } from '@/lib/billing/account';
import { ACCESS_COOKIE, billingConfig, isPro } from '@/lib/billing/stripe';
import { isRazorpayActive, razorpayConfig, subscriptionFromCookie } from '@/lib/billing/razorpay';
import { getScene } from '@/lib/scenes';

export const metadata: Metadata = { title: 'Grading labs', description: 'Advanced ChromaLab grading briefs, worked examples, and presets.' };

export default function LabsPage() {
  return (
    <div className="site-frame pt-12 md:pt-18">
      <p className="eyebrow mb-3">ChromaLab Pro</p>
      <h1 className="section-title">Advanced grading labs</h1>
      <p className="mt-4 max-w-xl text-base text-fg-2">Three project briefs with worked grades, a final review, and presets you can reuse in Studio.</p>
      <Suspense fallback={<LabOverview />}><LabAccess /></Suspense>
    </div>
  );
}

async function LabAccess() {
  const config = billingConfig();
  const razorpay = razorpayConfig();
  const cookie = (await cookies()).get(ACCESS_COOKIE)?.value;
  const subscription = config ? await resolveSubscription(config, cookie).catch(() => null) : null;
  const razorpaySubscription = razorpay ? await subscriptionFromCookie(cookie, razorpay).catch(() => null) : null;
  const active = razorpay ? isRazorpayActive(razorpaySubscription) : !!(config && subscription && isPro(subscription, config));
  if (!active) return <LabOverview />;
  return (
    <div className="mt-8 grid gap-6">
      {LABS.map((lab) => (
        <Card key={lab.id} className="grid gap-6 p-5 md:grid-cols-2 md:p-7">
          <div>
            <p className="mono mb-2 text-xs text-fg-3">{lab.minutes} min</p>
            <h2 className="text-2xl font-medium">{lab.title}</h2>
            <p className="mt-2 text-fg-2">{lab.brief}</p>
            <ol className="my-5 list-decimal space-y-2 pl-5 text-fg-2">{lab.steps.map((step) => <li key={step}>{step}</li>)}</ol>
            <h3 className="font-medium">Final review</h3><p className="mt-1 mb-5 text-fg-2">{lab.review}</p>
            <div className="flex flex-wrap gap-2">
              <Link href={`/editor?scene=${lab.scene}`} className={buttonVariants()}>Edit sample <ArrowRight /></Link>
              <a href={`${razorpay ? '/api/razorpay/preset' : '/api/billing/preset'}?lab=${lab.id}`} className={buttonVariants({ variant: 'outline' })}><Download /> {lab.preset}</a>
            </div>
          </div>
          <GradePreview scene={lab.scene} recipe={lab.recipe} />
        </Card>
      ))}
    </div>
  );
}

function LabOverview() {
  return (
    <>
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {LABS.map((lab) => (
          <Card key={lab.id} className="gap-4 pb-5">
            <div className="relative aspect-video"><Image alt="" src={getScene(lab.scene)!.src} fill sizes="(max-width: 768px) 100vw, 33vw" className="object-cover" /></div>
            <div className="px-5">
              <p className="mono mb-2 flex items-center gap-2 text-xs text-fg-3"><LockKeyhole size={14} /> Pro · {lab.minutes} min</p>
              <h2 className="text-lg font-medium">{lab.title}</h2><p className="mt-2 text-fg-2">{lab.brief}</p>
            </div>
          </Card>
        ))}
      </div>
      <div className="mt-7 flex flex-wrap gap-2">
        <Link href="/pricing" className={buttonVariants({ className: 'site-cta' })}>Compare plans <ArrowRight /></Link>
        <Link href="/learn" className={buttonVariants({ variant: 'outline', className: 'site-cta' })}>Open free Academy</Link>
      </div>
    </>
  );
}
