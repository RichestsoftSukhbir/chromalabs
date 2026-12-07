'use client';

import { Hint } from './Hint';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

type Option<T extends string> = { value: T; label: ReactNode; title?: string };

export function Segmented<T extends string>({ options, value, onChange, label, className = '' }: {
  options: Option<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const active = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const group = ref.current;
    const button = active.current;
    if (!group || !button) return;
    const measure = () => {
      if (!button.offsetWidth) return;
      group.style.setProperty('--segment-offset', `${button.offsetLeft}px`);
      group.style.setProperty('--segment-width', `${button.offsetWidth}px`);
      group.dataset.measured = '';
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(group);
    group.querySelectorAll('.seg-btn').forEach((option) => observer.observe(option));
    return () => observer.disconnect();
  }, [value]);

  return (
    <div
      ref={ref}
      className={`seg ${className}`}
      role="tablist"
      aria-label={label}
      onKeyDown={(event) => {
        const { key } = event;
        if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(key) || !options.length) return;
        event.preventDefault();
        const index = options.findIndex((option) => option.value === value);
        const next = key === 'Home' ? 0 : key === 'End' ? options.length - 1 :
          (index + (key === 'ArrowRight' ? 1 : options.length - 1)) % options.length;
        onChange(options[next].value);
        ref.current?.querySelectorAll<HTMLButtonElement>('.seg-btn')[next]?.focus();
      }}
    >
      <span className="seg-selection" aria-hidden="true" />
      {options.map((option) => {
        const button = (
          <button key={option.value} ref={option.value === value ? active : undefined} type="button" role="tab"
            className="seg-btn" aria-selected={option.value === value} tabIndex={option.value === value ? 0 : -1}
            onClick={() => onChange(option.value)}>
            {option.label}
          </button>
        );
        return option.title ? <Hint key={option.value} text={option.title}>{button}</Hint> : button;
      })}
    </div>
  );
}
