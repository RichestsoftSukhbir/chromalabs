'use client';

import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { ArrowRight, Link2 } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { EXERCISES } from '@/content/activities';
import { useProgress } from '@/store/library';

const subscribe = () => () => {};
const currentWeek = () => Math.floor((Date.now() + 3 * 86400000) / (7 * 86400000));
const serverWeek = () => null;

export function FeaturedChallenge() {
  const week = useSyncExternalStore(subscribe, currentWeek, serverWeek);
  const activity = EXERCISES[(week ?? 0) % EXERCISES.length];
  const score = useProgress((state) => state.activities[activity.id]?.best);
  const [message, setMessage] = useState('');
  const href = `/practice/${activity.id}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(new URL(href, window.location.origin).href);
      setMessage('Challenge link copied.');
    } catch { setMessage('Open the challenge to copy its address.'); }
  };
  return (
    <section className="mb-5 grid justify-items-start gap-2 border border-line bg-panel p-5">
      <p className="eyebrow">Weekly edit</p>
      <h2 className="text-xl font-medium">{activity.title}</h2>
      <p className="text-fg-2">{activity.summary}</p>
      <p className="text-xs text-fg-3">{activity.minutes} min{week !== null && score !== undefined ? ` · Personal best ${score}` : ''}</p>
      <div className="mt-1 flex flex-wrap gap-2">
        <Link href={href} className={buttonVariants({ variant: 'outline' })}>Try the weekly edit <ArrowRight /></Link>
        <button type="button" className={buttonVariants({ variant: 'ghost' })} onClick={copy}><Link2 /> Copy challenge link</button>
      </div>
      {message && <p className="text-sm text-fg-2" role="status">{message}</p>}
    </section>
  );
}
