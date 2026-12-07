'use client';

import { useId, type CSSProperties } from 'react';

export function RangeField({ label, value, min, max, onChange, step = 1, suffix = '', compact = false, disabled }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  compact?: boolean;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const id = useId();
  const display = `${value}${suffix}`;
  const fill = Math.min(100, Math.max(0, 100 * (value - min) / (max - min)));
  return (
    <div className={`range-field ${compact ? 'range-field-compact' : ''}`} style={{ '--range-fill': `${fill}%` } as CSSProperties}>
      <label htmlFor={id} className={compact ? 'sr-only' : undefined}>{label}</label>
      <span className="range-field-value" aria-hidden="true">{display}</span>
      <input id={id} type="range" min={min} max={max} step={step} value={value} disabled={disabled}
        aria-valuetext={suffix ? display : undefined} onChange={(event) => onChange(event.currentTarget.valueAsNumber)} />
    </div>
  );
}
