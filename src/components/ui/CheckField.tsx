'use client';

import { Checkbox } from '@base-ui/react/checkbox';
import { Check } from 'lucide-react';
import { useId, type ReactNode } from 'react';

export function CheckField({ label, checked, onChange, disabled }: {
  label: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <label className="check-field" htmlFor={id}>
      <Checkbox.Root className="check-field-box" checked={checked} onCheckedChange={onChange} disabled={disabled} id={id} aria-labelledby={`${id}-label`}>
        <Checkbox.Indicator><Check size={13} strokeWidth={2.5} /></Checkbox.Indicator>
      </Checkbox.Root>
      <span id={`${id}-label`}>{label}</span>
    </label>
  );
}
