import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { HintProvider } from '@/components/ui/Hint';
import './globals.css';

const interTight = localFont({
  src: './fonts/inter-tight.woff2',
  variable: '--font-inter-tight',
  weight: '100 900',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'ChromaLab — free private RAW tools and editing practice', template: '%s · ChromaLab' },
  description: 'Free private RAW tools and editing practice in your browser. Edit camera files locally, learn color grading, inspect XMP presets, and export without uploading your photos.',
  keywords: ['free photo editor for RAW files', 'RAW photos to practice editing', 'color grading photos', 'XMP file viewer', 'Lightroom alternative', 'private browser photo editor', 'RAW to JPG converter', 'color palette from image'],
  openGraph: { title: 'ChromaLab — private photo editing in your browser', description: 'Edit RAW photos, learn color grading, and build repeatable photo recipes. Your images stay on your device.', type: 'website' },
  icons: { icon: '/brand/mark-32.png', apple: '/brand/mark-192.png' },
};

export const viewport: Viewport = {
  themeColor: '#0c0c0d',
  colorScheme: 'dark',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={interTight.variable}>
      <body><HintProvider>{children}</HintProvider></body>
    </html>
  );
}
