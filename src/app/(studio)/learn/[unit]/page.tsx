import type { Metadata } from 'next';
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { UNITS, getUnit } from '@/content/course';
import { UnitFlow } from '@/components/learn/UnitFlow';

export function generateStaticParams() {
  return UNITS.map((u) => ({ unit: u.id }));
}

export async function generateMetadata({ params }: PageProps<'/learn/[unit]'>): Promise<Metadata> {
  const { unit } = await params;
  const u = getUnit(unit);
  return u ? { title: u.title, description: u.tagline } : {};
}

export default function UnitPage({ params }: PageProps<'/learn/[unit]'>) {
  return <Suspense><Unit params={params} /></Suspense>;
}

async function Unit({ params }: { params: PageProps<'/learn/[unit]'>['params'] }) {
  const { unit } = await params;
  if (!getUnit(unit)) notFound();
  return <UnitFlow key={unit} id={unit} />;
}
