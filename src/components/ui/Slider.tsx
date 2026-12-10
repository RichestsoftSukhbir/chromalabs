'use client';

import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import { Hint } from './Hint';
import { Icon } from './Icon';

type Props = {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  step?: number;
  def?: number;
  digits?: number;
  /** 'center' fills from zero, 'start' fills from the left, or a CSS gradient for axes that mean something */
  track?: 'center' | 'start' | string;
  signed?: boolean;
  compact?: boolean;
  disabled?: boolean;
  onChange: (v: number) => void;
  onCommit?: (v: number) => void;
  ariaLabel?: string;
  /** shows a pin button that adds the control to Favourites */
  pinned?: boolean;
  onPin?: () => void;
};

const fmt = (v: number, digits: number, signed: boolean) => {
  const s = v.toFixed(digits);
  if (!signed) return s;
  return v > 0 ? `+${s}` : /^-0(\.0+)?$/.test(s) ? s.slice(1) : s;
};

export function Slider({ label, value, min, max, step = 1, def = 0, digits = 0, track = 'center', signed = true, compact, disabled, onChange, onCommit, ariaLabel, pinned, onPin }: Props) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);

  const set = (raw: number, commit: boolean) => {
    if (!Number.isFinite(raw)) return;
    const v = +Math.min(max, Math.max(min, raw)).toFixed(digits);
    onChange(v);
    if (commit) onCommit?.(v);
  };

  const p = ((value - min) / (max - min)) * 100;
  const z = ((Math.max(min, Math.min(max, 0)) - min) / (max - min)) * 100;
  const axis = track !== 'center' && track !== 'start';
  const style = {
    '--a': `${track === 'start' ? 0 : Math.min(p, z)}%`,
    '--b': `${track === 'start' ? p : Math.max(p, z)}%`,
    ...(axis ? { '--track': track } : {}),
  } as CSSProperties;

  const commitDraft = () => {
    if (draft === null) return;
    const v = parseFloat(draft.replace('−', '-').replace(',', '.'));
    setDraft(null);
    if (Number.isFinite(v) && v !== value) set(v, true);
  };

  return (
    <div className={`ctl ${axis ? 'is-axis' : ''} ${value !== def ? 'is-changed' : ''} ${compact ? 'ctl-compact' : ''} ${disabled ? 'is-disabled' : ''}`} style={style}>
      <div className="ctl-head">
        <Hint text="Double-click to reset"><label htmlFor={id} className="ctl-label" onDoubleClick={() => set(def, true)}>{label}</label></Hint>
        {onPin && (
          <button type="button" className={`ctl-pin ${pinned ? 'is-on' : ''}`} aria-pressed={!!pinned}
            aria-label={`${pinned ? 'Remove' : 'Add'} ${typeof label === 'string' ? label : 'control'} ${pinned ? 'from' : 'to'} Favourites`} onClick={onPin}>
            <Icon name={pinned ? 'pinFill' : 'pin'} size={12} />
          </button>
        )}
        <input
          className="ctl-num"
          inputMode="decimal"
          spellCheck={false}
          disabled={disabled}
          aria-label={`${ariaLabel ?? (typeof label === 'string' ? label : 'Value')} value`}
          value={draft ?? fmt(value, digits, signed)}
          onFocus={(e) => { setDraft(fmt(value, digits, signed)); requestAnimationFrame(() => e.target.select()); }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitDraft}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') { setDraft(null); (e.target as HTMLInputElement).blur(); }
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault();
              const nv = value + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1);
              set(nv, true);
              setDraft(fmt(+Math.min(max, Math.max(min, nv)).toFixed(digits), digits, signed));
            }
          }}
        />
      </div>
      <div className="ctl-track">
        <input
          id={id}
          type="range"
          className="ctl-range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          aria-label={ariaLabel ?? (typeof label === 'string' ? label : undefined)}
          onChange={(e) => set(+e.target.value, false)}
          onPointerUp={(e) => onCommit?.(+(e.target as HTMLInputElement).value)}
          onKeyUp={(e) => { if (/^(Arrow|Page|Home|End)/.test(e.key)) onCommit?.(+(e.target as HTMLInputElement).value); }}
          onDoubleClick={() => set(def, true)}
        />
      </div>
    </div>
  );
}
