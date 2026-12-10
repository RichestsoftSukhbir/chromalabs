'use client';
/* eslint-disable @next/next/no-img-element -- decorative layers inside 3D transforms and CSS masks, where next/image's wrapper breaks the layout */

// The homepage as a short film: every section is a scene driven by scroll (GSAP ScrollTrigger).
// With "reduce motion" on, scenes show their final state and nothing is pinned or scrubbed.

import Link from 'next/link';
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { Aperture, ArrowRight, ArrowUpRight, Blend, Box, BrainCircuit, Check, CloudFog, CloudOff, Cpu, Crop, Download, Eraser, FileImage, Focus, Layers, LockKeyhole, MousePointerClick, PenTool, Scissors, SlidersHorizontal, Sparkles, SunMedium, Type, Users, WandSparkles, WifiOff, type LucideIcon } from 'lucide-react';
import Lenis from 'lenis';
import { AI_TOOLS, FREE_FEATURES, PRO_FEATURES } from '@/lib/billing/plans';

gsap.registerPlugin(ScrollTrigger, SplitText);

const ICONS: Record<(typeof AI_TOOLS)[number]['name'], LucideIcon> = {
  'AI remove background': Scissors, 'AI object select': MousePointerClick, 'AI remove': Eraser, 'AI backgrounds': Layers,
  'AI lens blur': Focus, 'AI relight': SunMedium, 'AI fog': CloudFog, 'AI crop to subject': Crop, 'AI masks in Develop': BrainCircuit, 'Smart Grade': WandSparkles,
};

const STEPS = [
  { n: '01', title: 'It finds the subject', text: 'Click AI select subject, or just hover. A trained model outlines the person, hair and all.' },
  { n: '02', title: 'It lifts it off the background', text: 'The old background drops away and its color is cleaned out of the edges.' },
  { n: '03', title: 'It builds a new scene', text: 'A studio sweep, a gradient or a blurred backdrop, with a soft shadow on the ground.' },
  { n: '04', title: 'It fixes the light', text: 'Exposure, color cast and contrast settle in. Every step stays an editable layer.' },
];

const EDITORS = [
  { tag: 'Compose', title: 'Layers like Photoshop', text: 'Layers, masks, blend modes, smart objects, pen paths, type and PSD files, with the AI tools one click away.', img: '/home/compose.webp', href: '/compose', cta: 'Open Compose' },
  { tag: 'Develop', title: 'RAW like Lightroom', text: 'Exposure, white balance, curves, color mixer and masks on camera files, with suggestions that explain themselves.', img: '/home/develop.webp', href: '/editor', cta: 'Develop a photo' },
  { tag: 'Tools', title: 'One-click jobs', text: 'Remove a background, enhance a photo, convert RAW or compress for the web. Drop a file and download the result.', img: '/home/portrait-cutout.webp', href: '/tools', cta: 'Browse tools', checker: true },
  { tag: 'Academy', title: 'Learn while you edit', text: 'Short lessons, quick checks and guided edits on real photos, from exposure to cinematic grades.', img: '/samples/mossy-waterfall.jpg', href: '/learn', cta: 'Start learning' },
];

const ROTATE = ['cuts out people.', 'erases objects.', 'relights scenes.', 'blurs backdrops.', 'fixes the color.'];

const DEMO = ['AI select subject', 'Remove background', 'New backdrop', 'Relight'];

const MARQUEE: [string, LucideIcon][][] = [
  [['Layers', Layers], ['Masks', Focus], ['Smart objects', Box], ['Blend modes', Blend], ['PSD files', FileImage], ['Pen paths', PenTool], ['Type', Type], ['Filters', SlidersHorizontal], ['Clipping masks', Layers]],
  [['AI cutouts', Scissors], ['AI object select', MousePointerClick], ['AI remove', Eraser], ['AI lens blur', Focus], ['AI relight', SunMedium], ['RAW files', Aperture], ['HEIC', FileImage], ['Curves', SlidersHorizontal], ['Live collaboration', Users], ['Batch export', Download]],
];

function Magnetic({ children, className = '', href }: { children: ReactNode; className?: string; href: string }) {
  return <Link href={href} className={`cine-btn ${className}`} data-magnetic><span>{children}</span></Link>;
}

export function HomeCinema() {
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const pick = useRef<(i: number) => void>(setActive);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const ctx = gsap.context(() => {
      const mm = gsap.matchMedia();

      // pointer light
      const spot = (e: PointerEvent) => { el.style.setProperty('--mx', `${e.clientX}px`); el.style.setProperty('--my', `${e.clientY}px`); };
      window.addEventListener('pointermove', spot, { passive: true });

      mm.add({ motion: '(prefers-reduced-motion: no-preference)', wide: '(min-width: 900px)' }, (c) => {
        const { motion, wide } = c.conditions as { motion: boolean; wide: boolean };
        if (!motion) return;

        // smooth scrolling that ScrollTrigger reads from the same clock
        const lenis = new Lenis({ duration: 1.15, easing: (t) => 1 - Math.pow(1 - t, 4), smoothWheel: true });
        lenis.on('scroll', ScrollTrigger.update);
        const raf = (t: number) => lenis.raf(t * 1000);
        gsap.ticker.add(raf);
        gsap.ticker.lagSmoothing(0);

        // magnetic buttons
        const offs = gsap.utils.toArray<HTMLElement>('[data-magnetic]').map((m) => {
          const x = gsap.quickTo(m, 'x', { duration: 0.6, ease: 'power3' }), y = gsap.quickTo(m, 'y', { duration: 0.6, ease: 'power3' });
          const move = (e: PointerEvent) => { const r = m.getBoundingClientRect(); x((e.clientX - r.left - r.width / 2) * 0.25); y((e.clientY - r.top - r.height / 2) * 0.3); };
          const leave = () => { x(0); y(0); };
          m.addEventListener('pointermove', move); m.addEventListener('pointerleave', leave);
          return () => { m.removeEventListener('pointermove', move); m.removeEventListener('pointerleave', leave); };
        });

        // tilt cards
        const tilts = gsap.utils.toArray<HTMLElement>('[data-tilt]').map((t) => {
          const deg = Number(t.dataset.tilt || 12);
          const rx = gsap.quickTo(t, 'rotationX', { duration: 0.8, ease: 'power3' }), ry = gsap.quickTo(t, 'rotationY', { duration: 0.8, ease: 'power3' });
          const move = (e: PointerEvent) => {
            const r = t.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
            ry((px - 0.5) * deg); rx((0.5 - py) * deg * 0.8);
            t.style.setProperty('--lx', `${px * 100}%`); t.style.setProperty('--ly', `${py * 100}%`);
          };
          const leave = () => { rx(0); ry(0); };
          t.addEventListener('pointermove', move); t.addEventListener('pointerleave', leave);
          return () => { t.removeEventListener('pointermove', move); t.removeEventListener('pointerleave', leave); };
        });

        // ------------------------------------------------------------------ scene 1: hero
        const intro = gsap.timeline({ defaults: { ease: 'expo.out' } });
        intro.from('.cine-hero-copy > *', { y: 28, opacity: 0, duration: 1.4, stagger: 0.09 }, 0.1)
          .from('.cine-demo', { y: 60, opacity: 0, rotationX: 14, scale: 0.96, duration: 1.8 }, 0.25)
          .from('.cine-demo-tool', { y: 10, opacity: 0, duration: 0.9, stagger: 0.06 }, 0.9);

        // the AI line cycles through what it does
        const words = gsap.utils.toArray<HTMLElement>('.cine-rot > span');
        gsap.set(words, { yPercent: 110, opacity: 0 });
        gsap.set(words[0], { yPercent: 0, opacity: 1 });
        let word = 0;
        const cycle = () => {
          const cur = words[word], next = words[(word + 1) % words.length];
          word = (word + 1) % words.length;
          gsap.to(cur, { yPercent: -110, opacity: 0, filter: 'blur(6px)', duration: 0.75, ease: 'power3.inOut', overwrite: true });
          gsap.fromTo(next, { yPercent: 110, opacity: 0, filter: 'blur(6px)' }, { yPercent: 0, opacity: 1, filter: 'blur(0px)', duration: 0.75, ease: 'power3.inOut', overwrite: true });
        };
        const rotTimer = window.setInterval(cycle, 2600);

        // the demo window plays the edit on a loop
        const tools = gsap.utils.toArray<HTMLElement>('.cine-demo-tool');
        const label = el.querySelector<HTMLElement>('.cine-demo-label');
        const at = (i: number) => () => { tools.forEach((b, j) => b.toggleAttribute('data-on', j === i)); if (label) label.textContent = i < 0 ? 'Ready' : `${DEMO[i]}…`; };
        const demo = gsap.timeline({ repeat: -1, repeatDelay: 0.6, delay: 1.4, defaults: { ease: 'power2.inOut' } });
        demo.set('.cine-demo-photo', { opacity: 1 }).set(['.cine-demo-edge', '.cine-demo-backdrop', '.cine-demo-shadow', '.cine-demo-warm'], { opacity: 0 })
          .set('.cine-demo-backdrop', { clipPath: 'circle(0% at 50% 55%)' }).set('.cine-demo-subject', { filter: 'saturate(.9) brightness(.96)' }).call(at(-1))
          .call(at(0), [], '+=0.5')
          .fromTo('.cine-demo-scan', { xPercent: -160, opacity: 1 }, { xPercent: 560, duration: 1.5, ease: 'power1.inOut' })
          .to('.cine-demo-edge', { opacity: 1, duration: 0.6 }, '-=0.7')
          .call(at(1), [], '+=0.5')
          .to('.cine-demo-photo', { opacity: 0, duration: 1 })
          .to('.cine-demo-edge', { opacity: 0, duration: 0.8 }, '<0.3')
          .call(at(2), [], '+=0.5')
          .to('.cine-demo-backdrop', { opacity: 1, duration: 0.01 })
          .to('.cine-demo-backdrop', { clipPath: 'circle(140% at 50% 55%)', duration: 1.4, ease: 'power3.inOut' })
          .to('.cine-demo-shadow', { opacity: 1, duration: 0.8 }, '<0.6')
          .call(at(3), [], '+=0.4')
          .to('.cine-demo-warm', { opacity: 1, duration: 1.2 })
          .to('.cine-demo-subject', { filter: 'saturate(1.12) brightness(1.05)', duration: 1.2 }, '<')
          .call(at(-1), [], '+=0.3')
          .to({}, { duration: 1.6 })
          .to('.cine-demo-photo', { opacity: 1, duration: 0.9 })
          .to(['.cine-demo-backdrop', '.cine-demo-shadow', '.cine-demo-warm'], { opacity: 0, duration: 0.9 }, '<');

        // scroll: the demo drifts up and the copy eases back
        gsap.timeline({ scrollTrigger: { trigger: '.cine-hero', start: 'top top', end: 'bottom top', scrub: 1.2 } })
          .to('.cine-hero-copy', { y: -60, opacity: 0.2, ease: 'none' }, 0)
          .to('.cine-demo-wrap', { y: -110, scale: 0.97, ease: 'none' }, 0);

        // ------------------------------------------------------------------ scene 2: watch the AI work
        const story = gsap.timeline({ scrollTrigger: wide
          ? { trigger: '.cine-story', start: 'top top', end: '+=260%', scrub: 1.2, pin: true, anticipatePin: 1 }
          : { trigger: '.cine-story', start: 'top 70%', end: 'bottom 30%', scrub: 1.2 } });
        const step = (i: number) => story.to('.cine-step', { opacity: (j) => (j === i ? 1 : 0.3), duration: 0.3 }, '<');
        story.set('.cine-step', { opacity: 0.3 }).to('.cine-step', { opacity: (j) => (j === 0 ? 1 : 0.3), duration: 0.1 })
          .fromTo('.cine-scan', { xPercent: -220, opacity: 1 }, { xPercent: 520, duration: 1, ease: 'none' })
          .to('.cine-glow', { opacity: 0.8, duration: 0.5 }, '<0.3')
          .to('.cine-scan', { opacity: 0, duration: 0.2 }, '>-0.1')
          .to('.cine-progress-line', { strokeDashoffset: 750, duration: 1, ease: 'none' }, 0);
        step(1);
        story.to('.cine-glow', { opacity: 0, duration: 0.5 }, '+=0.2')
          .to('.cine-story-photo', { opacity: 0, duration: 0.9 }, '<')
          .to('.cine-progress-line', { strokeDashoffset: 500, duration: 0.9, ease: 'none' }, '<');
        step(2);
        story.to('.cine-backdrop', { opacity: 1, clipPath: 'circle(140% at 50% 60%)', duration: 1 }, '+=0.2')
          .to('.cine-shadow', { opacity: 1, scaleX: 1, duration: 0.9 }, '<0.2')
          .to('.cine-progress-line', { strokeDashoffset: 250, duration: 1, ease: 'none' }, '<');
        step(3);
        story.to('.cine-subject', { filter: 'saturate(1.12) contrast(1.05) brightness(1.05)', duration: 0.9 }, '+=0.2')
          .to('.cine-warm', { opacity: 1, duration: 0.9 }, '<')
          .to('.cine-progress-line', { strokeDashoffset: 0, duration: 0.9, ease: 'none' }, '<')
          .to({}, { duration: 0.4 });

        // ------------------------------------------------------------------ scene 3: AI tools on a horizontal track
        const track = el.querySelector<HTMLElement>('.cine-track');
        if (track && wide) {
          const dist = () => track.scrollWidth - window.innerWidth + 96;
          gsap.to(track, { x: () => -dist(), ease: 'none', scrollTrigger: { trigger: '.cine-tools', start: 'top top', end: () => `+=${dist()}`, scrub: 1.2, pin: true, invalidateOnRefresh: true, anticipatePin: 1 } });
        } else {
          gsap.from('.cine-tool', { y: 40, opacity: 0, stagger: 0.06, duration: 1, ease: 'expo.out', scrollTrigger: { trigger: '.cine-tools', start: 'top 75%' } });
        }

        // ------------------------------------------------------------------ scene 4: pinned feature switcher
        let switcher: ScrollTrigger | undefined;
        if (wide) {
          switcher = ScrollTrigger.create({
            trigger: '.cine-editors', start: 'top top', end: `+=${EDITORS.length * 70}%`, pin: true, pinSpacing: true, anticipatePin: 1,
            onUpdate: (self) => {
              setActive(Math.min(EDITORS.length - 1, Math.floor(self.progress * EDITORS.length)));
              el.style.setProperty('--switch', self.progress.toFixed(4));
            },
          });
          pick.current = (i) => {
            if (!switcher) return;
            lenis.scrollTo(switcher.start + ((i + 0.5) / EDITORS.length) * (switcher.end - switcher.start), { duration: 1.2 });
          };
        }

        // ------------------------------------------------------------------ scene 5: privacy
        const privacy = new SplitText('.cine-privacy-title', { type: 'words', wordsClass: 'cine-word' });
        gsap.fromTo(privacy.words, { opacity: 0.15, y: 16 }, { opacity: 1, y: 0, stagger: 0.06, ease: 'none', scrollTrigger: { trigger: '.cine-privacy', start: 'top 80%', end: 'top 30%', scrub: 1 } });
        gsap.from('.cine-flow-node', { y: 30, opacity: 0, stagger: 0.14, duration: 1.1, ease: 'expo.out', scrollTrigger: { trigger: '.cine-flow', start: 'top 80%' } });

        // section headings rise in
        gsap.utils.toArray<HTMLElement>('.cine-rise').forEach((h) => gsap.from(h, { y: 40, opacity: 0, duration: 1.2, ease: 'expo.out', scrollTrigger: { trigger: h, start: 'top 85%' } }));

        return () => {
          offs.forEach((f) => f()); tilts.forEach((f) => f());
          window.clearInterval(rotTimer);
          privacy.revert();
          pick.current = setActive;
          gsap.ticker.remove(raf);
          lenis.destroy();
        };
      });

      return () => window.removeEventListener('pointermove', spot);
    }, el);
    return () => ctx.revert();
  }, []);

  return (
    <div ref={root} className="cine">
      {/* ---------------- scene 1 */}
      <section className="cine-hero" aria-labelledby="cine-title">
        <div className="cine-aurora" aria-hidden="true"><span /><span /><span /></div>
        <div className="cine-spot" aria-hidden="true" />
        <div className="cine-grid" aria-hidden="true" />
        <div className="cine-hero-inner site-frame">
          <div className="cine-hero-copy">
            <p className="cine-pill"><span className="cine-pill-dot" aria-hidden="true" />Free AI photo editor · runs in your browser</p>
            <h1 id="cine-title" className="cine-hero-title">
              <span>Free photo editing.</span>
              <span className="cine-hero-ai">AI <span className="cine-rot" aria-hidden="true">{ROTATE.map((w) => <span key={w}>{w}</span>)}</span><span className="sr-only">does the hard part.</span></span>
            </h1>
            <p className="cine-lede">A Photoshop-style layer editor and a Lightroom-style RAW editor, free on the web. The AI cuts out subjects, erases distractions and fixes light while you stay in control of every layer.</p>
            <div className="cine-ctas">
              <Magnetic href="/compose" className="is-primary">Start editing free <ArrowUpRight size={16} /></Magnetic>
              <Magnetic href="/tools/background-remover">Remove a background <ArrowRight size={16} /></Magnetic>
            </div>
            <ul className="cine-note">
              <li><Check size={14} aria-hidden="true" />No sign-up</li>
              <li><Check size={14} aria-hidden="true" />No install</li>
              <li><Check size={14} aria-hidden="true" />Photos stay on your device</li>
            </ul>
          </div>
          <div className="cine-demo-wrap" aria-hidden="true">
            <div className="cine-demo" data-tilt="6">
              <div className="cine-demo-bar">
                <span className="cine-demo-dots"><i /><i /><i /></span>
                <span className="cine-demo-file">portrait.jpg</span>
                <span className="cine-demo-status"><Sparkles size={12} /><span className="cine-demo-label">Ready</span></span>
              </div>
              <div className="cine-demo-canvas">
                <div className="cine-demo-checker" />
                <div className="cine-demo-backdrop" />
                <img className="cine-demo-photo" src="/home/portrait.webp" alt="" />
                <div className="cine-demo-shadow" />
                <img className="cine-demo-subject" src="/home/portrait-cutout.webp" alt="" />
                <div className="cine-demo-edge" />
                <div className="cine-demo-warm" />
                <div className="cine-demo-scan" />
              </div>
              <div className="cine-demo-dock">
                {DEMO.map((d, i) => { const Icon = [MousePointerClick, Scissors, Layers, SunMedium][i]; return <span key={d} className="cine-demo-tool"><Icon size={13} />{d}</span>; })}
              </div>
            </div>
          </div>
        </div>
        <div className="cine-scroll-cue" aria-hidden="true"><span />Scroll</div>
      </section>

      {/* ---------------- scene 2 */}
      <section className="cine-story" aria-labelledby="cine-story-title">
        <div className="cine-story-inner site-frame">
          <div className="cine-story-copy">
            <p className="cine-kicker">Watch the AI work</p>
            <h2 id="cine-story-title" className="cine-h2">One click. Four jobs done for you.</h2>
            <ol className="cine-steps">
              {STEPS.map((s) => <li key={s.n} className="cine-step"><span className="cine-step-n">{s.n}</span><div><h3>{s.title}</h3><p>{s.text}</p></div></li>)}
            </ol>
            <svg className="cine-progress" viewBox="0 0 4 1000" preserveAspectRatio="none" aria-hidden="true"><line x1="2" y1="0" x2="2" y2="1000" className="cine-progress-track" /><line x1="2" y1="0" x2="2" y2="1000" className="cine-progress-line" /></svg>
          </div>
          <div className="cine-story-stage" aria-hidden="true">
            <div className="cine-checker" />
            <div className="cine-backdrop" />
            <img className="cine-story-photo" src="/home/portrait.webp" alt="" />
            <div className="cine-shadow" />
            <img className="cine-subject" src="/home/portrait-cutout.webp" alt="" />
            <div className="cine-glow" />
            <div className="cine-warm" />
            <div className="cine-scan" />
          </div>
        </div>
      </section>

      {/* ---------------- scene 3 */}
      <section className="cine-tools" aria-labelledby="cine-tools-title">
        <div className="cine-tools-head site-frame">
          <p className="cine-kicker">AI tools</p>
          <h2 id="cine-tools-title" className="cine-h2 cine-rise">{AI_TOOLS.length} AI tools that edit your photos for you.</h2>
        </div>
        <ul className="cine-track">
          {AI_TOOLS.map((t, i) => {
            const Icon = ICONS[t.name];
            return <li key={t.name} className="cine-tool" style={{ '--hue': `${(i * 36 + 200) % 360}` } as CSSProperties}>
              <Link href={t.href} className="cine-tool-card" data-tilt>
                <span className="cine-tool-top"><span className="cine-tool-icon"><Icon size={20} aria-hidden="true" /></span><span className="cine-tier" data-tier={t.tier}>{t.tier}</span></span>
                <strong>{t.name}</strong>
                <span>{t.text}</span>
                <span className="cine-tool-go">Try it <ArrowUpRight size={14} /></span>
              </Link>
            </li>;
          })}
        </ul>
      </section>

      {/* ---------------- scene 4 */}
      <section className="cine-editors site-frame" aria-labelledby="cine-editors-title">
        <div className="cine-editors-head">
          <p className="cine-kicker">One studio</p>
          <h2 id="cine-editors-title" className="cine-h2">Everything a pro editor does. Free, in a tab.</h2>
        </div>
        <div className="cine-switch">
          <ol className="cine-switch-list">
            {EDITORS.map((e, i) => (
              <li key={e.tag} data-on={active === i || undefined}>
                <button type="button" aria-pressed={active === i} onClick={() => pick.current(i)}>
                  <span className="cine-switch-n">{String(i + 1).padStart(2, '0')}</span>
                  <span className="cine-switch-title"><small>{e.tag}</small>{e.title}</span>
                </button>
                <div className="cine-switch-body"><div>
                  <p>{e.text}</p>
                  <Link href={e.href} className="cine-card-link" tabIndex={active === i ? undefined : -1}>{e.cta} <ArrowRight size={15} /></Link>
                </div></div>
              </li>
            ))}
          </ol>
          <div className="cine-switch-stage">
            {EDITORS.map((e, i) => (
              <div key={e.tag} className={`cine-switch-shot ${e.checker ? 'is-checker' : ''}`} data-on={active === i || undefined} data-past={i < active || undefined}>
                <img src={e.img} alt={active === i ? `${e.tag} preview` : ''} loading="lazy" />
              </div>
            ))}
            <span className="cine-switch-bar" aria-hidden="true"><i /></span>
          </div>
        </div>
      </section>

      {/* ---------------- scene 5 */}
      <section className="cine-marquee" aria-label="What you can do">
        <p className="cine-marquee-head">Everything in one tab</p>
        {MARQUEE.map((row, r) => (
          <div key={r} className="cine-marquee-row" data-dir={r ? 'right' : 'left'}>
            <ul className="cine-marquee-inner">
              {[...row, ...row].map(([w, Icon], i) => <li key={i} aria-hidden={i >= row.length || undefined}><Icon size={15} aria-hidden="true" />{w}</li>)}
            </ul>
          </div>
        ))}
      </section>

      <section className="cine-privacy site-frame" aria-labelledby="cine-privacy-title">
        <div className="cine-privacy-copy">
          <p className="cine-kicker"><LockKeyhole size={13} aria-hidden="true" />Private by design</p>
          <h2 id="cine-privacy-title" className="cine-privacy-title">Your photos stay on your device. The AI comes to them.</h2>
          <p className="cine-privacy-lede">Every model runs inside your browser tab. It downloads once, is cached, and edits your photo locally, so there is nothing to upload and nothing to delete later.</p>
          <ul className="cine-facts">
            <li><CloudOff size={16} aria-hidden="true" /><b>No upload</b><span>Photos never reach a server</span></li>
            <li><WifiOff size={16} aria-hidden="true" /><b>Works offline</b><span>Once a model is cached</span></li>
            <li><Check size={16} aria-hidden="true" /><b>No per-image fees</b><span>Free tools stay free</span></li>
          </ul>
        </div>
        <div className="cine-flow" aria-hidden="true">
          <div className="cine-flow-bar"><span className="cine-demo-dots"><i /><i /><i /></span><span className="cine-flow-url"><LockKeyhole size={11} />chromalab · this tab</span></div>
          <div className="cine-flow-body">
            <div className="cine-flow-node"><div className="cine-flow-thumb"><img src="/home/portrait.webp" alt="" /></div><span>Your photo</span></div>
            <svg className="cine-flow-line" viewBox="0 0 100 10" preserveAspectRatio="none"><line x1="0" y1="5" x2="100" y2="5" /></svg>
            <div className="cine-flow-node is-model"><div className="cine-flow-chip"><Cpu size={22} /></div><span>AI model<small>runs on your GPU</small></span></div>
            <svg className="cine-flow-line" viewBox="0 0 100 10" preserveAspectRatio="none"><line x1="0" y1="5" x2="100" y2="5" /></svg>
            <div className="cine-flow-node"><div className="cine-flow-thumb is-checker"><img src="/home/portrait-cutout.webp" alt="" /></div><span>Result</span></div>
          </div>
          <div className="cine-flow-meter"><span><CloudOff size={14} />Sent to servers</span><b>0 bytes</b></div>
        </div>
      </section>

      {/* ---------------- scene 6 */}
      <section className="cine-plans site-frame" aria-labelledby="cine-plans-title">
        <h2 id="cine-plans-title" className="cine-h2 cine-rise">Start free. Go Pro when you want more.</h2>
        <div className="cine-plan-grid">
          <article className="cine-plan" data-tilt>
            <span className="cine-card-tag">Free</span>
            <ul>{FREE_FEATURES.slice(0, 5).map((f) => <li key={f}><Check size={15} />{f}</li>)}</ul>
            <Magnetic href="/compose" className="is-primary">Start editing free <ArrowUpRight size={16} /></Magnetic>
          </article>
          <article className="cine-plan is-pro" data-tilt>
            <span className="cine-card-tag">Pro</span>
            <ul>{PRO_FEATURES.slice(0, 5).map((f) => <li key={f}><Sparkles size={15} />{f}</li>)}</ul>
            <Magnetic href="/pricing">See Pro <ArrowRight size={16} /></Magnetic>
          </article>
        </div>
      </section>
    </div>
  );
}
