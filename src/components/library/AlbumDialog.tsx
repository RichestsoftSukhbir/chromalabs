'use client';

import { useId, useRef, useState, type RefObject } from 'react';
import { Input } from '@base-ui/react/input';
import { AppModal } from '@/components/ui/AppModal';
import { Button } from '@/components/ui/button';

export function AlbumDialog({ open, count, onClose, onCreate, returnFocus }: {
  open: boolean;
  count: number;
  onClose: () => void;
  onCreate: (name: string) => void;
  returnFocus: RefObject<HTMLElement | null>;
}) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const input = useRef<HTMLElement>(null);
  const labelId = useId();
  const errorId = useId();
  const close = () => {
    setName(''); setError('');
    onClose();
  };
  return (
    <AppModal open={open} onClose={close} heading="New album" initialFocus={input} returnFocus={returnFocus}
      description={count ? `Add ${count} selected ${count === 1 ? 'photo' : 'photos'} to this album.` : 'Create an empty album and add photos when you’re ready.'}>
      <form className="app-modal-form" noValidate onSubmit={(event) => {
        event.preventDefault();
        const trimmed = name.trim();
        if (!trimmed) { setError('Enter an album name.'); input.current?.focus(); return; }
        onCreate(trimmed);
        close();
      }}>
        <label className="app-modal-field" htmlFor={labelId}>Album name
          <Input ref={input} id={labelId} className="app-text-input" maxLength={60} value={name}
            aria-invalid={!!error} aria-describedby={error ? errorId : undefined}
            onValueChange={(value) => { setName(value); if (error) setError(''); }} />
        </label>
        {error && <p id={errorId} className="app-field-error" role="alert">{error}</p>}
        <footer className="app-modal-actions">
          <Button type="button" variant="outline" onClick={close}>Cancel</Button>
          <Button type="submit">Create album</Button>
        </footer>
      </form>
    </AppModal>
  );
}
