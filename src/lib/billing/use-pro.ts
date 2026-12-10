'use client';

import { create } from 'zustand';
import { useEffect } from 'react';

type ProState = { status: 'unknown' | 'checking' | 'pro' | 'free'; check: (force?: boolean) => Promise<boolean> };

/** Pro membership, asked once per page load from the billing API. */
export const usePro = create<ProState>()((set, get) => ({
  status: 'unknown',
  check: async (force = false) => {
    const s = get().status;
    if (!force && (s === 'pro' || s === 'free')) return s === 'pro';
    set({ status: 'checking' });
    try {
      const r = await fetch('/api/billing/pro', { cache: 'no-store' });
      const pro = r.ok && !!(await r.json() as { pro?: boolean }).pro;
      set({ status: pro ? 'pro' : 'free' });
      return pro;
    } catch {
      set({ status: 'free' });
      return false;
    }
  },
}));

export function useProStatus() {
  const status = usePro((s) => s.status);
  useEffect(() => { if (status === 'unknown') void usePro.getState().check(); }, [status]);
  return status;
}

export const PRO_TOOLS = {
  subject: 'High-detail select subject',
  sky: 'High-detail select sky',
  focus: 'Focus area',
  skin: 'Select skin',
  removeBg: 'High-detail remove background',
  contentAware: 'Content-aware fill',
  remove: 'Remove tool',
  skyReplace: 'Sky replacement',
  depthBlur: 'Depth blur',
  skinSmooth: 'Skin smoothing',
  superZoom: 'Super zoom',
  harmonize: 'Harmonize',
  matchColor: 'Match color',
  denoise: 'Denoise',
  styleMemory: 'Style memory',
  smartMasks: 'High-detail subject and sky masks',
  aiFog: 'AI fog',
  aiRelight: 'AI relight',
} as const;
export type ProTool = keyof typeof PRO_TOOLS;
