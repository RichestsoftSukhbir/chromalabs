'use client';

import { create } from 'zustand';

type ToastState = { message: string; id: number; show: (m: string, ms?: number) => void };

let timer: ReturnType<typeof setTimeout> | undefined;

export const useToast = create<ToastState>()((set) => ({
  message: '',
  id: 0,
  show: (message, ms = 2600) => {
    clearTimeout(timer);
    set((s) => ({ message, id: s.id + 1 }));
    timer = setTimeout(() => set({ message: '' }), ms);
  },
}));

export const toast = (m: string, ms?: number) => useToast.getState().show(m, ms);

export function Toaster() {
  const message = useToast((s) => s.message);
  return (
    <div className={`toast ${message ? 'is-on' : ''}`} role="status" aria-live="polite">
      {message}
    </div>
  );
}
