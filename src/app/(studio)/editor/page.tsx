import type { Metadata } from 'next';
import { Suspense } from 'react';
import { EditorClient } from './EditorClient';

export const metadata: Metadata = {
  title: 'Studio',
  description: 'Grade a photo in the browser: light, curves, color mixer, grading wheels and full-resolution export.',
};

export default function EditorPage() {
  return (
    <Suspense>
      <EditorClient />
    </Suspense>
  );
}
