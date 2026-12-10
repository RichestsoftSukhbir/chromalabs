import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AssignmentPage } from './AssignmentPage';

export const metadata: Metadata = { title: 'Assignment' };

export default function Page({ params }: PageProps<'/learn/[unit]/assignment'>) {
  return <Suspense><AssignmentPage params={params} /></Suspense>;
}
