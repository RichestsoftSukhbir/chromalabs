'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { ArrowUpRight } from 'lucide-react';
import './footer.css';

const COLUMNS = [
  { title: 'Create', links: [['Compose', '/compose'], ['Develop', '/editor'], ['Library', '/editor?view=library'], ['Presets', '/presets']] },
  { title: 'AI tools', links: [['Background remover', '/tools/background-remover'], ['Image enhancer', '/tools/image-enhancer'], ['RAW to JPG', '/tools/raw-to-jpg'], ['All tools', '/tools']] },
  { title: 'Learn', links: [['Academy', '/learn'], ['Practice', '/practice'], ['Lightroom alternative', '/lightroom-alternative']] },
  { title: 'ChromaLab', links: [['Pricing', '/pricing'], ['Account', '/account'], ['Support', '/support'], ['Privacy', '/privacy'], ['Terms', '/terms'], ['Photo credits', '/credits']] },
] as const;

const WORD = 'ChromaLab';

export function SiteFooter() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // letters rise in once the footer is on screen
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { el.dataset.in = ''; io.disconnect(); } }, { threshold: 0.15 });
    io.observe(el);
    const word = el.querySelector<HTMLElement>('.sf-word');
    const move = (e: PointerEvent) => {
      if (!word) return;
      const r = word.getBoundingClientRect();
      word.style.setProperty('--wx', `${e.clientX - r.left}px`);
      word.style.setProperty('--wy', `${e.clientY - r.top}px`);
    };
    el.addEventListener('pointermove', move);
    return () => { io.disconnect(); el.removeEventListener('pointermove', move); };
  }, []);

  return (
    <footer ref={ref} className="sf">
      <div className="sf-grid" aria-hidden="true" />
      <div className="sf-inner site-frame">
        <div className="sf-top">
          <div>
            <p className="sf-kicker">Free AI photo editor</p>
            <h2 className="sf-title">Your next edit is one click away.</h2>
          </div>
          <Link href="/compose" className="sf-cta">Start editing free <ArrowUpRight size={18} /></Link>
        </div>
        <nav className="sf-cols" aria-label="Footer">
          {COLUMNS.map((c) => (
            <div key={c.title}>
              <h3>{c.title}</h3>
              <ul>{c.links.map(([label, href]) => <li key={href}><Link href={href}>{label}</Link></li>)}</ul>
            </div>
          ))}
        </nav>
        <p className="sf-small">Photos and projects stay on this device unless you export or share them.</p>
      </div>
      <div className="sf-word" aria-hidden="true">
        <div className="sf-light" />
        <span className="sf-letters">{[...WORD].map((ch, i) => <span key={i} style={{ transitionDelay: `${i * 55}ms` }}>{ch}</span>)}</span>
      </div>
      <p className="sr-only">ChromaLab</p>
    </footer>
  );
}
