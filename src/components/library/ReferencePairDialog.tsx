'use client';

import { useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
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
      <FilePick label="Original photo" file={original} disabled={busy} onPick={(f) => { setOriginal(f); setError(''); }} />
      <FilePick label="Reference photo" file={reference} disabled={busy} onPick={(f) => { setReference(f); setError(''); }} />
      {error && <p role="alert" className="app-field-error">{error}</p>}
      <footer className="app-modal-actions">
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={busy || !original || !reference}>{busy ? 'Opening photo…' : 'Open match preview'}</Button>
      </footer>
    </form>
  </AppModal>;
}

/** File chooser styled as a button that shows the chosen file name. */
function FilePick({ label, file, disabled, onPick }: { label: string; file?: File; disabled?: boolean; onPick: (f: File | undefined) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return <div className="app-modal-field">
    <span>{label}</span>
    <div className="file-pick">
      <Button type="button" variant="outline" disabled={disabled} onClick={() => input.current?.click()}><ImagePlus size={15} aria-hidden="true" />{file ? 'Change' : 'Choose photo'}</Button>
      <span className={file ? 'file-pick-name' : 'file-pick-name muted'}>{file ? file.name : 'No photo chosen'}</span>
    </div>
    <input ref={input} type="file" accept={ACCEPT_ATTR} hidden aria-label={label}
      onChange={(event) => { onPick(event.target.files?.[0]); event.target.value = ''; }} />
  </div>;
}
