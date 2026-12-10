'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

type Tip = { text: string; x: number; y: number; place: 'below' | 'above' };

const DELAY = 380;

/**
 * App-wide styled tooltips. Any element with a `title` gets the app's tooltip instead of
 * the browser's: on first hover or keyboard focus the text moves to `data-tip`, so the
 * native tooltip never appears. Elements can also set `data-tip` directly.
 */
export function TooltipLayer() {
  const [tip, setTip] = useState<Tip | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const owner = useRef<Element | null>(null);
  const node = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const adopt = (el: Element) => {
      const title = el.getAttribute('title');
      if (title === null) return;
      el.removeAttribute('title');
      if (!title.trim()) return;
      el.setAttribute('data-tip', title);
      // keep an accessible name for icon-only controls that relied on the title
      if (!el.hasAttribute('aria-label') && !el.textContent?.trim()) el.setAttribute('aria-label', title);
    };
    const target = (from: EventTarget | null) => {
      const el = from instanceof Element ? from.closest('[title], [data-tip]') : null;
      if (!el) return null;
      adopt(el);
      return el.getAttribute('data-tip') ? el : null;
    };
    const hide = () => { clearTimeout(timer.current); owner.current = null; setTip(null); };
    const show = (el: Element) => {
      clearTimeout(timer.current);
      owner.current = el;
      timer.current = setTimeout(() => {
        if (owner.current !== el || !el.isConnected) return;
        const r = el.getBoundingClientRect();
        const text = el.getAttribute('data-tip') ?? '';
        const below = r.bottom + 40 < window.innerHeight;
        setTip({ text, x: r.left + r.width / 2, y: below ? r.bottom + 7 : r.top - 7, place: below ? 'below' : 'above' });
      }, DELAY);
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const el = target(e.target);
      if (el === owner.current) return;
      if (el) show(el); else hide();
    };
    const focus = (e: FocusEvent) => {
      const el = target(e.target);
      if (el && (e.target as Element).matches?.(':focus-visible')) show(el);
    };
    const out = (e: PointerEvent) => { if (!(e.relatedTarget instanceof Node) || !owner.current?.contains(e.relatedTarget)) hide(); };
    document.addEventListener('pointerover', over, true);
    document.addEventListener('pointerout', out, true);
    document.addEventListener('focusin', focus, true);
    document.addEventListener('focusout', hide, true);
    for (const ev of ['pointerdown', 'wheel', 'keydown', 'scroll'] as const) window.addEventListener(ev, hide, { capture: true, passive: true });
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener('pointerover', over, true);
      document.removeEventListener('pointerout', out, true);
      document.removeEventListener('focusin', focus, true);
      document.removeEventListener('focusout', hide, true);
      for (const ev of ['pointerdown', 'wheel', 'keydown', 'scroll'] as const) window.removeEventListener(ev, hide, { capture: true });
    };
  }, []);

  // keep the tooltip inside the window
  useEffect(() => {
    const el = node.current;
    if (!el || !tip) return;
    const w = el.offsetWidth;
    el.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, tip.x - w / 2))}px`;
  }, [tip]);

  if (!tip || typeof document === 'undefined') return null;
  return createPortal(
    <div ref={node} role="tooltip" className="hint-popup tip-layer" data-place={tip.place}
      style={{ top: tip.y, left: tip.x }}>{tip.text}</div>,
    document.body,
  );
}
