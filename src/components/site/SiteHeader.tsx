'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { Icon } from '@/components/ui/Icon';

const NAV = [
  { href: '/editor', label: 'Studio' },
  { href: '/tools', label: 'Tools' },
  { href: '/presets', label: 'Presets' },
  { href: '/learn', label: 'Academy' },
  { href: '/practice', label: 'Practice' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/account', label: 'Account' },
];

export function SiteHeader() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-canvas/90 backdrop-blur-sm">
      <div className="site-frame flex h-16 items-center gap-7">
        <Link href="/" className="flex items-center gap-2 text-[17px] font-semibold text-fg no-underline">
          <Image src="/brand/mark-64.png" width={24} height={24} alt="" priority className="rounded-md" />
          ChromaLab
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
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
