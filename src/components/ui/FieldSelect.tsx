'use client';

import { useRef, useState } from 'react';
import { Select } from '@base-ui/react/select';
import { Check, ChevronDown } from 'lucide-react';

export function FieldSelect<T extends string>({ label, value, onChange, options, id, disabled }: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: readonly { value: T; label: string }[];
  id?: string;
  disabled?: boolean;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  return (
    <Select.Root onOpenChange={(open) => { if (open) setContainer(trigger.current?.closest<HTMLElement>('dialog, .slideshow, [data-app-modal]') ?? null); }} value={value} items={options} disabled={disabled} modal={false} onValueChange={(next) => { if (next !== null) onChange(next); }}>
      <Select.Trigger ref={trigger} id={id} aria-label={label} className="field-select">
        <Select.Value className="field-select-value" />
        <Select.Icon><ChevronDown size={13} /></Select.Icon>
      </Select.Trigger>
      <Select.Portal container={container ?? undefined}>
        <Select.Positioner positionMethod="fixed" sideOffset={5} align="start" alignItemWithTrigger={false} className="field-select-position">
          <Select.Popup className="field-select-popup">
            <Select.List>
              {options.map((option) => (
                <Select.Item className="field-select-item" key={option.value} value={option.value}>
                  <Select.ItemIndicator className="field-select-item-check"><Check size={13} /></Select.ItemIndicator>
                  <Select.ItemText className="field-select-item-text">{option.label}</Select.ItemText>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}
