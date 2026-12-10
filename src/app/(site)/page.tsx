import { Suspense } from 'react';
import { SponsorPlacement } from '@/components/site/SponsorPlacement';
import { HomeCinema } from '@/components/site/home/HomeCinema';
import './home.css';

export const metadata = {
  alternates: { canonical: '/' },
  title: 'Free AI Photo Editor Online – A Photoshop and Lightroom Alternative',
  description: 'Edit photos free in your browser with layers like Photoshop and RAW grading like Lightroom. AI removes backgrounds, selects objects, erases distractions and fixes light in one click.',
  keywords: ['AI photo editor', 'free photo editor online', 'AI background remover', 'remove objects from photo', 'Photoshop alternative', 'Lightroom alternative', 'free RAW editor'],
};

export default function Home() {
  return (
    <>
      <HomeCinema />
      <Suspense fallback={null}><SponsorPlacement placement="home" className="site-frame mt-8" /></Suspense>
    </>
  );
}
