'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

const TARGETS = 'main :is(h1, h2, .section-title, .display-title, article, .utility-dropzone, .tool-card, .pricing-table-wrap, details)';

/**
 * Site pages: headings and cards below the fold rise in once as they scroll into view.
 * The homepage has its own film, and tool interfaces are left alone.
 */
export function SiteReveal() {
  const path = usePathname();
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const els = [...document.querySelectorAll<HTMLElement>(TARGETS)].filter((el) =>
      !el.closest('.cine, .utility-workspace, [data-no-reveal]') && el.getBoundingClientRect().top > window.innerHeight * 0.92);
    els.forEach((el, i) => { el.classList.add('rv'); el.style.setProperty('--rv-delay', `${(i % 4) * 60}ms`); });
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add('rv-in'); io.unobserve(e.target); }
    }, { rootMargin: '0px 0px -8% 0px' });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [path]);
  return null;
}
