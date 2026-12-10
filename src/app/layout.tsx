import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import Script from 'next/script';
import { HintProvider } from '@/components/ui/Hint';
import { TooltipLayer } from '@/components/ui/TooltipLayer';
import { publicOrigin } from '@/lib/auth/config';
import './globals.css';

const interTight = localFont({
  src: './fonts/inter-tight.woff2',
  variable: '--font-inter-tight',
  weight: '100 900',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(publicOrigin()),
  title: { default: 'ChromaLab — free private RAW tools and editing practice', template: '%s · ChromaLab' },
  description: 'Free private RAW tools and editing practice in your browser. Edit camera files locally, learn color grading, inspect XMP presets, and export without uploading your photos.',
  keywords: ['free photo editor for RAW files', 'RAW photos to practice editing', 'color grading photos', 'XMP file viewer', 'Lightroom alternative', 'private browser photo editor', 'RAW to JPG converter', 'color palette from image'],
  openGraph: { title: 'ChromaLab — private RAW editing and color practice', description: 'Edit RAW photos, learn color grading, and build repeatable photo recipes. Your images stay on your device.', type: 'website', siteName: 'ChromaLab', images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'ChromaLab private RAW photo editing and practice' }] },
  twitter: { card: 'summary_large_image', title: 'ChromaLab — private RAW editing and color practice', description: 'Free browser-based RAW tools, color grading lessons, and editing practice.', images: ['/opengraph-image'] },
  robots: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1, 'max-video-preview': -1 },
  verification: { google: process.env.GOOGLE_SITE_VERIFICATION },
  icons: { icon: '/icon.svg', shortcut: '/icon.svg', apple: '/brand/mark-192.png' },
};

export const viewport: Viewport = {
  themeColor: '#0c0c0d',
  colorScheme: 'dark',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  const structuredData = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Organization', name: 'ChromaLab', url: publicOrigin(), logo: `${publicOrigin()}/brand/mark-192.png` },
      { '@type': 'WebApplication', name: 'ChromaLab', url: publicOrigin(), applicationCategory: 'MultimediaApplication', operatingSystem: 'Web browser', description: 'Private browser-based RAW photo editing, color grading practice, XMP inspection, palette extraction, and export tools.', offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' } },
    ],
  };
  return (
    <html lang="en" className={interTight.variable}>
      <body>
        <HintProvider>{children}<TooltipLayer /></HintProvider>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />
        <Script id="microsoft-clarity" strategy="afterInteractive">
          {`
            (function (window, document, projectId) {
              window.clarity = window.clarity || function () {
                (window.clarity.q = window.clarity.q || []).push(arguments);
              };
              const tag = document.createElement('script');
              tag.async = true;
              tag.src = 'https://www.clarity.ms/tag/' + projectId;
              document.head.appendChild(tag);
            })(window, document, 'zpprkafd5t');
          `}
        </Script>
      </body>
    </html>
  );
}
