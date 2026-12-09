'use client';

import { useState } from 'react';
import { AppModal } from '@/components/ui/AppModal';
import { Button } from '@/components/ui/button';
import { ACCEPT_ATTR, validateFile } from '@/lib/editor-actions';

export function ReferencePairDialog({ onClose, onOpenMatched }: {
  onClose: () => void;
  onOpenMatched: (original: File, reference: File) => Promise<boolean>;
}) {
  const [original, setOriginal] = useState<File>();
  const [reference, setReference] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  return <AppModal open heading="Match a reference photo" description="Choose the photo to edit and the photo with the color and tone you want."
    onClose={() => { if (!busy) onClose(); }}>
    <form className="app-modal-form reference-pair-form" data-clarity-mask="True" aria-busy={busy} onSubmit={(event) => {
      event.preventDefault();
      if (!original || !reference || busy) return;
      const problem = validateFile(original);
      if (problem) { setError(problem); return; }
      setBusy(true);
      setError('');
      void onOpenMatched(original, reference).then((opened) => {
        if (!opened) setError('Could not open the original photo. Choose another file and try again.');
      }).catch(() => setError('Could not open the original photo. Try again.')).finally(() => setBusy(false));
    }}>
      <label className="app-modal-field">Original photo
        <input type="file" accept={ACCEPT_ATTR} className="app-text-input" required disabled={busy}
          onChange={(event) => { setOriginal(event.target.files?.[0]); setError(''); }} />
      </label>
      <label className="app-modal-field">Reference photo
        <input type="file" accept={ACCEPT_ATTR} className="app-text-input" required disabled={busy}
          onChange={(event) => { setReference(event.target.files?.[0]); setError(''); }} />
      </label>
      {error && <p role="alert" className="app-field-error">{error}</p>}
      <footer className="app-modal-actions">
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={busy || !original || !reference}>{busy ? 'Opening photo…' : 'Open match preview'}</Button>
      </footer>
    </form>
  </AppModal>;
}
