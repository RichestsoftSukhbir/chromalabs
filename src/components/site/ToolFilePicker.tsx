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

  return (
    <div className="utility-dropzone" data-over={over || undefined}
      onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = disabled ? 'none' : 'copy'; setOver(!disabled); }}
      onDragLeave={(event) => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setOver(false); }}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        if (!disabled && event.dataTransfer.files.length) onPick(Array.from(event.dataTransfer.files));
      }}>
      <FileUp aria-hidden="true" size={27} />
      <p>{label}</p>
      <span>{hint}</span>
      <Button type="button" className="site-cta" disabled={disabled} onClick={() => input.current?.click()}>{multiple ? 'Choose files' : 'Choose file'}</Button>
      <input type="file" hidden ref={input} accept={accept} multiple={multiple}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = '';
          if (files.length) onPick(files);
        }} />
    </div>
  );
}
