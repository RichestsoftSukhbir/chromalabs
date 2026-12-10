'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRef, useState } from 'react';
import { ArrowRight, ChevronDown, Sparkles } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { Icon } from '@/components/ui/Icon';
import { toolGroups, tools } from '@/content/tools';

const NAV = [
  { href: '/editor', label: 'Studio' },
  { href: '/compose', label: 'Compose' },
  { href: '/presets', label: 'Presets' },
  { href: '/learn', label: 'Academy' },
  { href: '/practice', label: 'Practice' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/account', label: 'Account' },
];

const featuredConverters = new Set(['image-converter', 'png-converter', 'jpg-converter', 'webp-converter', 'raw-to-jpg', 'heic-to-jpg', 'png-to-webp', 'svg-to-png']);
const menuTools = tools.filter(({ group, slug }) => group !== 'convert' || featuredConverters.has(slug));

export function SiteHeader() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsTrigger = useRef<HTMLButtonElement>(null);
  const hover = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-canvas/90 backdrop-blur-sm">
      <div className="site-frame flex h-16 items-center gap-7">
        <Link href="/" className="flex items-center gap-2 text-[17px] font-semibold text-fg no-underline">
          <Image src="/brand/mark-64.png" width={24} height={24} alt="" priority className="rounded-md" />
          ChromaLab
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          <div onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setToolsOpen(false); }}
            onPointerEnter={() => { clearTimeout(hover.current); hover.current = setTimeout(() => setToolsOpen(true), 120); }}
            onPointerLeave={() => { clearTimeout(hover.current); hover.current = setTimeout(() => setToolsOpen(false), 220); }}
            onKeyDown={(event) => { if (toolsOpen && event.key === 'Escape') { setToolsOpen(false); toolsTrigger.current?.focus(); } }}>
            <button type="button" ref={toolsTrigger} className="site-nav-link site-tools-trigger text-[13px]" aria-expanded={toolsOpen}
              aria-controls="site-tools-mega" data-active={path.startsWith('/tools') || undefined} onClick={() => setToolsOpen(!toolsOpen)}>Tools <ChevronDown aria-hidden="true" size={13} /></button>
            <div id="site-tools-mega" className="site-tools-mega" data-open={toolsOpen || undefined} inert={!toolsOpen}>
              <div className="stm-feature">
                <div className="stm-feature-art" aria-hidden="true"><Image src="/home/portrait-cutout.webp" alt="" fill sizes="280px" /></div>
                <p className="stm-kicker"><Sparkles size={13} aria-hidden="true" />AI photo tools</p>
                {menuTools.filter(({ group }) => group === 'ai').map(({ name, slug, intro }) => (
                  <Link key={slug} href={`/tools/${slug}`} className="stm-ai" aria-current={path === `/tools/${slug}` ? 'page' : undefined} onClick={() => setToolsOpen(false)}>
                    <strong>{name}<ArrowRight size={14} aria-hidden="true" /></strong><span>{intro.split(/(?<=\.)\s/)[0]}</span>
                  </Link>
                ))}
              </div>
              <div className="stm-main">
                <div className="stm-cols">
                  {toolGroups.filter(({ id }) => id !== 'ai' && id !== 'pdf').map(({ id, label }) => <section key={id} aria-labelledby={`nav-tools-${id}`}>
                    <h2 id={`nav-tools-${id}`}>{label}</h2>
                    <ul>{menuTools.filter(({ group }) => group === id).map(({ name, slug }) => <li key={slug}>
                      <Link href={`/tools/${slug}`} aria-current={path === `/tools/${slug}` ? 'page' : undefined} onClick={() => setToolsOpen(false)}>{name}</Link>
                    </li>)}</ul>
                  </section>)}
                </div>
                <section className="stm-pdf" aria-labelledby="nav-tools-pdf">
                  <h2 id="nav-tools-pdf">PDF tools</h2>
                  <ul>{menuTools.filter(({ group }) => group === 'pdf').map(({ name, slug }) => <li key={slug}>
                    <Link href={`/tools/${slug}`} aria-current={path === `/tools/${slug}` ? 'page' : undefined} onClick={() => setToolsOpen(false)}>{name}</Link>
                  </li>)}</ul>
                </section>
                <Link className="site-tools-all" href="/tools" onClick={() => setToolsOpen(false)}>View all {tools.length} tools <ArrowRight aria-hidden="true" size={15} /></Link>
              </div>
            </div>
          </div>
          {NAV.map((n) => {
            const active = path.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href} aria-current={active ? 'page' : undefined}
                className="site-nav-link text-[13px]">
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Link href="/editor" className={buttonVariants({ className: 'h-9 px-3.5' })}>Open Studio</Link>
          <button type="button" className="grid size-9 place-items-center rounded-lg text-fg-2 hover:bg-hover lg:hidden" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} onClick={() => setOpen(!open)}>
            <Icon name={open ? 'x' : 'menu'} size={18} />
          </button>
        </div>
      </div>
      {open && (
        <nav aria-label="Main" className="border-t border-line px-5 py-2 lg:hidden">
          <details className="site-tools-mobile">
            <summary>Tools <ChevronDown aria-hidden="true" size={15} /></summary>
            <Link href="/tools" onClick={() => setOpen(false)}>View all tools</Link>
            {toolGroups.map(({ id, label }) => <details key={id}>
              <summary>{label}<ChevronDown aria-hidden="true" size={14} /></summary>
              {menuTools.filter(({ group }) => group === id).map(({ name, slug }) => <Link key={slug} href={`/tools/${slug}`} onClick={() => setOpen(false)}>{name}</Link>)}
            </details>)}
          </details>
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2.5 text-[15px] text-fg-2 no-underline hover:bg-raised hover:text-fg">{n.label}</Link>
          ))}
        </nav>
      )}
    </header>
  );
}
