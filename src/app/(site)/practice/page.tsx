import type { Metadata } from 'next';
import { FeaturedChallenge } from '@/components/learn/FeaturedChallenge';
import { SponsorPlacement } from '@/components/site/SponsorPlacement';
import { Suspense } from 'react';
import { EXERCISES } from '@/content/activities';
import { ActivityList, ProgressSummary } from '@/components/learn/ActivityList';

export const metadata: Metadata = { alternates: { canonical: '/practice' }, title: 'RAW Photos to Practice Editing – Free Challenges', description: 'Download free RAW photos to practice editing, then fix exposure, white balance, contrast, and color in scored browser challenges.' };

export default function PracticePage() {
  return (
    <div className="mx-auto max-w-[1200px] px-5 pt-12 md:px-8 md:pt-16">
      <div className="grid gap-10 md:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] md:gap-14">
        <aside className="flex flex-col gap-6 md:sticky md:top-24 md:self-start">
          <h1 className="text-[32px] font-medium leading-[1.15] tracking-[-0.01em]">RAW photos to practice editing</h1>
          <p className="text-[15px] leading-[24px] text-fg-2">
            Every tool is unlocked. Rebuild a grade from a reference, or find what is wrong with a photo and correct it. Scores come from the mean CIEDE2000 difference between your render and the reference.
          </p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px] text-fg-2">
            <dt className="mono text-fg">ΔE &lt; 1</dt><dd>indistinguishable side by side</dd>
            <dt className="mono text-fg">ΔE 2–4</dt><dd>close, visible on careful comparison</dd>
            <dt className="mono text-fg">ΔE &gt; 6</dt><dd>a clearly different grade</dd>
          </dl>
          <ProgressSummary ids={EXERCISES.map((e) => e.id)} />
        </aside>
        <div><FeaturedChallenge /><ActivityList ids={EXERCISES.map((e) => e.id)} base="/practice" /><Suspense fallback={null}><SponsorPlacement placement="practice" className="mt-7" /></Suspense></div>
      </div>
    </div>
  );
}
