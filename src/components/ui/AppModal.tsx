'use client';

import { Dialog } from '@base-ui/react/dialog';
import { X } from 'lucide-react';
import type { ReactNode, RefObject } from 'react';
import { Button } from './button';

export function AppModal({ open, onClose, heading, description, initialFocus, returnFocus, className, children }: {
  open: boolean;
  onClose: () => void;
  heading: ReactNode;
  description?: string;
  initialFocus?: RefObject<HTMLElement | null>;
  returnFocus?: RefObject<HTMLElement | null>;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Backdrop className="app-modal-backdrop" />
        <Dialog.Popup className={className ? `app-modal ${className}` : 'app-modal'} data-app-modal initialFocus={initialFocus} finalFocus={returnFocus}>
          <header className="app-modal-header">
            <Dialog.Title>{heading}</Dialog.Title>
            <Dialog.Close render={<Button type="button" variant="ghost" size="icon" aria-label="Close dialog"><X /></Button>} />
          </header>
          {description && <Dialog.Description className="app-modal-description">{description}</Dialog.Description>}
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
