'use client';

import { useRef, useState } from 'react';
import { FileUp } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function ToolFilePicker({ accept, multiple = false, label, hint, disabled, onPick }: {
  accept: string;
  multiple?: boolean;
  label: string;
  hint: string;
  disabled: boolean;
  onPick: (files: File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [dropped, setDropped] = useState(0);
  const pick = (files: File[]) => { setDropped((n) => n + 1); onPick(files); };

  return (
    <div className="utility-dropzone" data-over={over || undefined} data-dropped={dropped || undefined} key={dropped ? `d${dropped}` : undefined}
      onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = disabled ? 'none' : 'copy'; setOver(!disabled); }}
      onDragLeave={(event) => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setOver(false); }}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        if (!disabled && event.dataTransfer.files.length) pick(Array.from(event.dataTransfer.files));
      }}>
      <span className="drop-orbit" aria-hidden="true"><FileUp size={27} /></span>
      <p>{label}</p>
      <span>{hint}</span>
      <Button type="button" className="site-cta" disabled={disabled} onClick={() => input.current?.click()}>{multiple ? 'Choose files' : 'Choose file'}</Button>
      <input type="file" hidden ref={input} accept={accept} multiple={multiple}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = '';
          if (files.length) pick(files);
        }} />
    </div>
  );
}
