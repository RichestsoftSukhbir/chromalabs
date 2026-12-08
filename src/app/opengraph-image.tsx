import { ImageResponse } from 'next/og';

export const alt = 'ChromaLab private RAW photo editing and color practice';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    <div style={{ background: '#0c0c0d', color: '#f4f5f2', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: '100%', height: '100%', padding: '72px', fontFamily: 'Arial' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '18px', color: '#d5ff54', fontSize: 28, fontWeight: 700 }}><div style={{ width: 46, height: 46, borderRadius: 12, background: 'linear-gradient(135deg, #d5ff54, #6fa8ff, #f06cff)', display: 'flex' }} />ChromaLab</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '22px' }}><div style={{ display: 'flex', fontSize: 68, lineHeight: 1.05, fontWeight: 700, letterSpacing: '-3px' }}>Private RAW editing. Practice that teaches.</div><div style={{ display: 'flex', fontSize: 28, color: '#b2b6b2' }}>Free browser tools, color grading lessons, and local photo workflows.</div></div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 22, color: '#8f958f' }}><span>chromalabs.vercel.app</span><span>RAW · color · practice</span></div>
    </div>,
    { ...size },
  );
}
