'use client';

import Link from 'next/link';
import { create } from 'zustand';
import { AppModal } from './AppModal';
import { Icon } from './Icon';
import { PRO_TOOLS, usePro, type ProTool } from '@/lib/billing/use-pro';

const useUpsell = create<{ tool: ProTool | null; set: (t: ProTool | null) => void }>()((set) => ({ tool: null, set: (tool) => set({ tool }) }));

/** Resolves true for members; otherwise shows the upgrade dialog and resolves false. */
export async function requirePro(tool: ProTool): Promise<boolean> {
  const pro = await usePro.getState().check();
  if (!pro) useUpsell.getState().set(tool);
  return pro;
}

export function ProBadge() {
  return <span className="pro-badge" aria-label="Pro">Pro</span>;
}

export function ProUpsell() {
  const tool = useUpsell((s) => s.tool);
  const close = () => useUpsell.getState().set(null);
  return (
    <AppModal open={!!tool} onClose={close} heading={tool ? `${PRO_TOOLS[tool]} is a Pro tool` : 'Pro tool'}
      description="Pro unlocks the automatic tools that do the slow parts for you. They still run on your device, so your photos stay private.">
      <ul className="pro-list">
        <li><Icon name="subject" size={16} />High-detail subject, sky and background detection with finer edges</li>
        <li><Icon name="remove" size={16} />Content-aware fill and the Remove brush</li>
        <li><Icon name="sky" size={16} />Sky replacement, depth blur, skin smoothing and super zoom</li>
        <li><Icon name="brain" size={16} />Style memory: grading suggestions learned from your own edits</li>
      </ul>
      <div className="pro-actions">
        <button type="button" className="btn btn-quiet" onClick={close}>Not now</button>
        <Link className="btn btn-primary" href="/pricing" onClick={close}><Icon name="crown" size={16} />See Pro plans</Link>
      </div>
    </AppModal>
  );
}
