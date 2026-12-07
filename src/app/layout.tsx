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
  description: 'ChromaLab is a private browser RAW photo editor, color grading course, and local photo toolkit. Correct exposure, white balance, curves, and color without uploading your photos.',
  keywords: ['online RAW photo editor', 'browser photo editor', 'free color grading software', 'photo color correction', 'white balance tool', 'Lightroom alternative', 'local photo editor', 'RAW image editor', 'learn color grading'],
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
