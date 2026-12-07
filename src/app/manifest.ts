import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'ChromaLab — private RAW editing practice',
    short_name: 'ChromaLab',
    description: 'Private browser-based RAW editing, color grading practice, and photo tools.',
    start_url: '/',
    display: 'standalone',
    background_color: '#0c0c0d',
    theme_color: '#0c0c0d',
    orientation: 'any',
    icons: [{ src: '/brand/mark-192.png', sizes: '192x192', type: 'image/png' }, { src: '/brand/mark-512.png', sizes: '512x512', type: 'image/png' }],
  };
}
