'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRef, useState } from 'react';
import { ArrowRight, ChevronDown } from 'lucide-react';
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
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-canvas/90 backdrop-blur-sm">
      <div className="site-frame flex h-16 items-center gap-7">
        <Link href="/" className="flex items-center gap-2 text-[17px] font-semibold text-fg no-underline">
          <Image src="/brand/mark-64.png" width={24} height={24} alt="" priority className="rounded-md" />
          ChromaLab
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          <div onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setToolsOpen(false); }}
            onKeyDown={(event) => { if (toolsOpen && event.key === 'Escape') { setToolsOpen(false); toolsTrigger.current?.focus(); } }}>
            <button type="button" ref={toolsTrigger} className="site-nav-link site-tools-trigger text-[13px]" aria-expanded={toolsOpen}
              aria-controls="site-tools-mega" data-active={path.startsWith('/tools') || undefined} onClick={() => setToolsOpen(!toolsOpen)}>Tools <ChevronDown aria-hidden="true" size={13} /></button>
            <div id="site-tools-mega" className="site-tools-mega" hidden={!toolsOpen}>
              <div className="site-tools-mega-grid">
                {toolGroups.map(({ id, label }) => <section key={id} aria-labelledby={`nav-tools-${id}`}>
                  <h2 id={`nav-tools-${id}`}>{label}</h2>
                  <ul>{menuTools.filter(({ group }) => group === id).map(({ name, slug }) => <li key={slug}>
                    <Link href={`/tools/${slug}`} aria-current={path === `/tools/${slug}` ? 'page' : undefined} onClick={() => setToolsOpen(false)}>{name}</Link>
                  </li>)}</ul>
                </section>)}
              </div>
              <Link className="site-tools-all" href="/tools" onClick={() => setToolsOpen(false)}>View all tools <ArrowRight aria-hidden="true" size={15} /></Link>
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

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-line">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-4 px-5 py-10 text-[13px] text-fg-3 md:flex-row md:items-center md:justify-between md:px-8">
        <div className="flex flex-wrap gap-x-4 gap-y-2"><span>ChromaLab</span><Link href="/support" className="hover:underline">Support</Link><Link href="/account" className="hover:underline">Account and billing</Link><Link href="/privacy" className="hover:underline">Privacy</Link><Link href="/terms" className="hover:underline">Terms</Link></div>
        <p>Photos and projects stay on this device unless you export them · <Link href="/credits" className="text-fg-2 underline-offset-4 hover:underline">Photo credits</Link></p>
      </div>
    </footer>
  );
}
