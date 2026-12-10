import type { Metadata } from 'next';
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { EXERCISES, getActivity } from '@/content/activities';
import { ActivityRunner } from '@/components/learn/ActivityRunner';

export function generateStaticParams() {
  return EXERCISES.map((e) => ({ exercise: e.id }));
}

export async function generateMetadata({ params }: PageProps<'/practice/[exercise]'>): Promise<Metadata> {
  const { exercise } = await params;
  const a = getActivity(exercise);
  return a ? { title: a.title, description: a.summary } : {};
}

// params are read inside Suspense so navigation can show the shell immediately
export default function ExercisePage({ params }: PageProps<'/practice/[exercise]'>) {
  return (
    <Suspense>
      <Runner params={params} />
    </Suspense>
  );
}

async function Runner({ params }: { params: PageProps<'/practice/[exercise]'>['params'] }) {
  const { exercise } = await params;
  const a = getActivity(exercise);
  if (!a || a.kind !== 'exercise') notFound();
  return <ActivityRunner key={a.id} id={a.id} />;
}
