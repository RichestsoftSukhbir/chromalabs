import type { Metadata } from 'next';
import { LearnPath } from '@/components/learn/LearnPath';

export const metadata: Metadata = { title: 'Academy', description: 'Learn color grading through an open syllabus with interactive readings, quizzes, guided edits and assignments on your own photos.' };

export default function LearnPage() {
  return <LearnPath />;
}
