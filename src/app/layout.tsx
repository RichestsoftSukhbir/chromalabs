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
  title: { default: 'ChromaLab — learn color, master light', template: '%s · ChromaLab' },
  description: 'A browser photo editor that teaches color grading. Grade photos, see the recipe behind every edit, and practice with scored exercises. Everything runs on your device.',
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
