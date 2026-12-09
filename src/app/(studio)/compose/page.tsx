import type { Metadata } from 'next';
import { Compose } from '@/components/compose/Compose';

export const metadata: Metadata = {
  title: 'Compose — Layered Photo Editor',
  description: 'A layered photo editor in the browser: layers, masks, adjustment layers, selections, healing, filters, type, shapes and PSD files. Photos stay on your device.',
  alternates: { canonical: '/compose' },
};

export default function ComposePage() {
  return <Compose />;
}
