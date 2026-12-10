'use client';

// Saving, closing and file exports that must never lose work silently.

import { toast } from '@/components/ui/Toast';
import { download, slug } from '@/lib/editor-actions';
import { PROJECT_EXT, psdLosses, saveRecent, writeProjectFile, writePsdFile } from './files';
import { useCompose } from './store';
import { useComposeUI } from './ui';

const S = () => useCompose.getState();
const message = (e: unknown) => (e instanceof Error && e.message ? e.message : 'The browser storage may be full.');

let warnedAutosave = false;

/** Saves to recent documents on this device. Returns false and explains when it fails. */
export async function saveNow(quiet = false): Promise<boolean> {
  const d = S().doc;
  if (!d) return true;
  try {
    await saveRecent(d);
    warnedAutosave = false;
    if (!quiet) toast('Saved to recent documents on this device');
    return true;
  } catch (e) {
    // autosave failures are reported once until a save works again
    if (!quiet || !warnedAutosave) toast(`Could not save to this device: ${message(e)} Use File > Save project file to keep a copy.`, 8000);
    warnedAutosave = true;
    return false;
  }
}

/** Closes the document only after its last change is safely stored. */
export async function closeDocument() {
  const d = S().doc;
  if (!d) return;
  S().setBusy('Saving…');
  let ok = false, error = '';
  try { await saveRecent(d); ok = true; } catch (e) { error = message(e); } finally { S().setBusy(''); }
  if (ok) { S().close(); return; }
  useComposeUI.getState().setDialog({ id: 'saveFailed', error });
}

/** Native project file: every layer, mask, group, smart object and text stays editable. */
export async function saveProjectFile() {
  const d = S().doc;
  if (!d) return;
  S().setBusy('Writing project file…');
  try {
    download(await writeProjectFile(d), `${slug(d.name)}${PROJECT_EXT}`);
    toast('Project file saved. Open it in Compose to keep editing every layer.');
  } catch (e) { toast(`Could not write the project file: ${message(e)}`); }
  finally { S().setBusy(''); }
}

/** PSD export. Warns first about anything Photoshop's format cannot keep editable. */
export async function savePsd(force = false) {
  const d = S().doc;
  if (!d) return;
  const losses = psdLosses(d);
  if (losses.length && !force) { useComposeUI.getState().setDialog({ id: 'psdLoss', losses }); return; }
  S().setBusy('Writing PSD…');
  try {
    const { blob } = await writePsdFile(d);
    download(blob, `${slug(d.name)}.psd`);
    toast(d.layers.some((l) => l.kind === 'text') ? 'Saved as PSD. Text layers stay editable.' : 'Saved as PSD');
  } catch (e) { toast(`Could not write the PSD: ${message(e)}`); }
  finally { S().setBusy(''); }
}
