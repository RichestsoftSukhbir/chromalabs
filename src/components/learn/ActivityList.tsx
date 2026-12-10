'use client';

import Link from 'next/link';
import { useHydrated } from '@/lib/use-client';
import { Icon } from '@/components/ui/Icon';
import { useProgress } from '@/store/library';
import { getActivity, type Activity } from '@/content/activities';

// Activities carry goal functions, so server pages pass ids and the list looks them up here.
const lookup = (ids: string[]) => ids.map(getActivity).filter((a): a is Activity => !!a);

// Persisted progress is only read after hydration, so server and client markup match.
export { useHydrated };

export function ActivityList({ ids, base }: { ids: string[]; base: '/learn' | '/practice' }) {
  const items = lookup(ids);
  const hydrated = useHydrated();
  const activities = useProgress((s) => s.activities);
  return (
    <ol className="flex flex-col divide-y divide-line overflow-hidden rounded-2xl border border-line bg-panel">
      {items.map((a, i) => {
        const p = hydrated ? activities[a.id] : undefined;
        return (
          <li key={a.id}>
            <Link href={`${base}/${a.id}`} className="grid grid-cols-[32px_minmax(0,1fr)_auto] items-start gap-4 px-5 py-4 no-underline transition-colors hover:bg-raised">
              <span className={`mono mt-0.5 grid size-6 place-items-center rounded-full text-[11px] ${p?.completed ? 'bg-accent/15 text-accent' : 'bg-control text-fg-3'}`}>
                {p?.completed ? <Icon name="check" size={13} label="Completed" /> : i + 1}
              </span>
              <span className="flex min-w-0 flex-col gap-1">
                <span className="text-[15px] font-medium text-fg">{a.title}</span>
                <span className="text-[13px] leading-[20px] text-fg-2">{a.summary}</span>
              </span>
              <span className="mono whitespace-nowrap text-right text-[12px] text-fg-3">
                {p?.attempts.length ? `best ${p.best}` : `${a.minutes} min`}
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

export function ProgressSummary({ ids }: { ids: string[] }) {
  const items = lookup(ids);
  const hydrated = useHydrated();
  const activities = useProgress((s) => s.activities);
  const done = hydrated ? items.filter((a) => activities[a.id]?.completed).length : 0;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex justify-between text-[13px] text-fg-2"><span>Progress</span><span className="mono">{done} of {items.length}</span></div>
      <div className="h-1 overflow-hidden rounded-full bg-control" role="progressbar" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={done}>
        <div className="h-full origin-left rounded-full bg-accent transition-transform duration-500" style={{ transform: `scaleX(${done / items.length})` }} />
      </div>
    </div>
  );
}
