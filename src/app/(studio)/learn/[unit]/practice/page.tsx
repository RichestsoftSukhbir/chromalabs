import type { Metadata } from 'next';
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { UNITS, getUnit } from '@/content/course';
import { getActivity } from '@/content/activities';
import { ActivityRunner } from '@/components/learn/ActivityRunner';

export function generateStaticParams() {
  return UNITS.map((u) => ({ unit: u.id }));
}

export async function generateMetadata({ params }: PageProps<'/learn/[unit]/practice'>): Promise<Metadata> {
  const { unit } = await params;
  const u = getUnit(unit);
  return u ? { title: `${u.title} · practice` } : {};
}

export default function PracticePage({ params }: PageProps<'/learn/[unit]/practice'>) {
  return <Suspense><Runner params={params} /></Suspense>;
}

async function Runner({ params }: { params: PageProps<'/learn/[unit]/practice'>['params'] }) {
  const { unit } = await params;
  const u = getUnit(unit);
  const a = u && getActivity(u.practice);
  if (!u || !a) notFound();
  return <ActivityRunner key={a.id} id={a.id} unitId={u.id} />;
}
