import type { Metadata } from 'next';
import { LearnPath } from '@/components/learn/LearnPath';

export const metadata: Metadata = { alternates: { canonical: '/learn' }, title: 'Color Grading Photos – Free Step-by-Step Course', description: 'Learn color grading photos step by step with interactive lessons on exposure, white balance, curves, masks, color wheels, and film looks.' };

export default function LearnPage() {
  return <LearnPath />;
}
