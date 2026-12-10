'use client';

// Styled controls for Compose. Nothing here uses the browser's own select, number,
// checkbox or colour widgets, so every panel and dialog looks the same.

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { NumberField } from '@base-ui/react/number-field';
import { Popover } from '@base-ui/react/popover';
import { Slider as BaseSlider } from '@base-ui/react/slider';
import { CheckField } from '@/components/ui/CheckField';
import { FieldSelect } from '@/components/ui/FieldSelect';
import { Slider } from '@/components/ui/Slider';
import { useComposePrefs } from '@/lib/compose/store';

export { Slider };

/** Dropdown built on Base UI Select. */
export function Select<T extends string>({ label, value, options, onChange, disabled, className }: {
  label: string; value: T; options: readonly { value: T; label: string }[] | readonly T[];
  onChange: (v: T) => void; disabled?: boolean; className?: string;
}) {
  const items = (options as readonly (T | { value: T; label: string })[]).map((o) => (typeof o === 'string' ? { value: o, label: o } : o));
  return <span className={`cx-select ${className ?? ''}`}><FieldSelect label={label} value={value} options={items} onChange={onChange} disabled={disabled} /></span>;
}

export function Check({ label, checked, onChange }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  return <CheckField label={label} checked={checked} onChange={onChange} />;
}

/**
 * Number box like Photoshop's: type a value, use the arrow keys (Shift for ×10),
 * the mouse wheel, or drag the label left and right to scrub.
 */
export function NumberBox({ label, value, min, max, step = 1, suffix, onChange, onCommit, hideLabel, disabled, width, digits }: {
  label: string; value: number; min?: number; max?: number; step?: number; suffix?: string;
  onChange: (v: number) => void; onCommit?: (v: number) => void; hideLabel?: boolean; disabled?: boolean; width?: number; digits?: number;
}) {
  const decimals = digits ?? (step < 1 ? Math.min(3, String(step).split('.')[1]?.length ?? 2) : 0);
  return (
    <NumberField.Root className="cx-numbox" value={value} min={min} max={max} step={step} smallStep={step / 10} largeStep={step * 10}
      disabled={disabled} allowWheelScrub format={{ maximumFractionDigits: decimals, useGrouping: false }}
      onValueChange={(v) => { if (v !== null && Number.isFinite(v)) onChange(v); }}
      onValueCommitted={(v) => { if (v !== null && Number.isFinite(v)) onCommit?.(v); }}>
      <NumberField.ScrubArea className={`cx-numbox-label ${hideLabel ? 'sr-only' : ''}`} pixelSensitivity={2}>
        <label>{label}</label>
        <NumberField.ScrubAreaCursor className="cx-numbox-cursor">↔</NumberField.ScrubAreaCursor>
      </NumberField.ScrubArea>
      <NumberField.Group className="cx-numbox-group" style={width ? { '--cx-num-w': `${width}px` } as CSSProperties : undefined}>
        <NumberField.Input className="cx-numbox-input" aria-label={label} />
        {suffix && <span className="cx-numbox-suffix">{suffix}</span>}
      </NumberField.Group>
    </NumberField.Root>
  );
}

/** Bare slider track on Base UI, for places without a label row (zoom bars and the like). */
export function RangeBar({ label, value, min, max, step = 1, onChange, onCommit, background }: {
  label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; onCommit?: (v: number) => void; background?: string;
}) {
  return (
    <BaseSlider.Root className="cx-rangebar" value={value} min={min} max={max} step={step}
      onValueChange={(v) => onChange(v as number)} onValueCommitted={(v) => onCommit?.(v as number)}>
      <BaseSlider.Control className="cx-rangebar-control">
        <BaseSlider.Track className="cx-rangebar-track" style={background ? { background } : undefined}>
          {!background && <BaseSlider.Indicator className="cx-rangebar-fill" />}
          <BaseSlider.Thumb className="cx-rangebar-thumb" aria-label={label} />
        </BaseSlider.Track>
      </BaseSlider.Control>
    </BaseSlider.Root>
  );
}

// ---------------------------------------------------------------------------
// colour picker

function hexToHsv(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, max ? d / max : 0, max];
}
function hsvToHex(h: number, s: number, v: number) {
  const f = (n: number) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return `#${[f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('')}`;
}
const SWATCHES = ['#000000', '#ffffff', '#7f7f7f', '#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#00c7be', '#0a84ff', '#5e5ce6', '#bf5af2', '#ff2d55', '#a2845e', '#f2e2c9', '#1c3a5f', '#2f6f5e'];
const validHex = (s: string) => /^#?[0-9a-f]{6}$/i.test(s.trim());

function drag(onMove: (x: number, y: number) => void, onEnd?: () => void) {
  return (e: RPointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const at = (ev: PointerEvent | RPointerEvent) => {
      const r = el.getBoundingClientRect();
      onMove(Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height)));
    };
    at(e);
    const move = (ev: PointerEvent) => at(ev);
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); onEnd?.(); };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  };
}

/** Saturation and brightness square, hue strip, hex field and recent colours. */
export function ColorPicker({ value, onChange, onCommit }: { value: string; onChange: (hex: string) => void; onCommit?: (hex: string) => void }) {
  const [hsv, setHsv] = useState(() => hexToHsv(value));
  const [hex, setHex] = useState(value);
  const last = useRef(value);
  const recent = useComposePrefs((s) => s.recent);
  // follow outside changes without losing the hue of greys
  useEffect(() => {
    if (value.toLowerCase() === last.current.toLowerCase()) return;
    last.current = value;
    const next = hexToHsv(value);
    setHsv((o) => (next[1] === 0 || next[2] === 0 ? [o[0], next[1], next[2]] : next)); setHex(value);
  }, [value]);
  const emit = (h: number, s: number, v: number) => {
    const out = hsvToHex(h, s, v);
    setHsv([h, s, v]); setHex(out); last.current = out; onChange(out);
  };
  const commit = () => { onCommit?.(last.current); useComposePrefs.getState().pushRecent(last.current); };
  const [h, s, v] = hsv;
  return (
    <div className="cx-picker">
      <div className="cx-picker-sv" style={{ backgroundColor: `hsl(${h} 100% 50%)` }} role="slider" aria-label="Saturation and brightness"
        aria-valuetext={`Saturation ${Math.round(s * 100)}%, brightness ${Math.round(v * 100)}%`} aria-valuenow={Math.round(s * 100)} tabIndex={0}
        onPointerDown={(e) => drag((x, y) => emit(h, x, 1 - y), commit)(e)}
        onKeyDown={(e) => {
          const d = e.shiftKey ? 0.1 : 0.01;
          const m: Record<string, [number, number]> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] };
          if (!m[e.key]) return;
          e.preventDefault();
          emit(h, Math.max(0, Math.min(1, s + m[e.key][0])), Math.max(0, Math.min(1, v + m[e.key][1]))); commit();
        }}>
        <span className="cx-picker-dot" style={{ left: `clamp(7px, ${s * 100}%, calc(100% - 7px))`, top: `clamp(7px, ${(1 - v) * 100}%, calc(100% - 7px))`, background: hex }} />
      </div>
      <div className="cx-picker-hue" role="slider" aria-label="Hue" aria-valuemin={0} aria-valuemax={360} aria-valuenow={Math.round(h)} tabIndex={0}
        onPointerDown={(e) => drag((x) => emit(x * 360, s, v), commit)(e)}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          emit((h + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 15 : 2) + 360) % 360, s, v); commit();
        }}>
        <span className="cx-picker-thumb" style={{ left: `clamp(7px, ${(h / 360) * 100}%, calc(100% - 7px))` }} />
      </div>
      <div className="cx-picker-row">
        <span className="cx-picker-now" style={{ background: hex }} aria-hidden="true" />
        <label className="cx-picker-field cx-picker-hexfield"><span>Hex</span>
          <input className="cx-picker-hex mono" aria-label="Hex color" value={hex.replace('#', '')} spellCheck={false} maxLength={7}
            onChange={(e) => {
              const raw = e.target.value.trim().replace('#', '');
              setHex(`#${raw}`);
              if (validHex(raw)) { const c = `#${raw.toLowerCase()}`; last.current = c; setHsv(hexToHsv(c)); onChange(c); }
            }}
            onBlur={() => { if (!validHex(hex)) setHex(last.current); else commit(); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur(); } }} />
        </label>
      </div>
      <div className="cx-picker-rgb">
        {(['R', 'G', 'B'] as const).map((ch, ci) => {
          const n = parseInt((validHex(hex) ? hex : hsvToHex(h, s, v)).replace('#', ''), 16);
          const val = (n >> (16 - ci * 8)) & 255;
          return <NumberBox key={ch} label={ch} min={0} max={255} width={44} value={val}
            onChange={(v) => {
              const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
              rgb[ci] = Math.round(Math.max(0, Math.min(255, v)));
              const c = `#${rgb.map((x) => x.toString(16).padStart(2, '0')).join('')}`;
              const hv = hexToHsv(c); emit(hv[0], hv[1], hv[2]);
            }} onCommit={commit} />;
        })}
      </div>
      <div className="cx-picker-swatches" aria-label="Colors">
        {[...new Set([...recent.slice(0, 6), ...SWATCHES])].slice(0, 16).map((c) => <button key={c} type="button" style={{ background: c }} aria-label={c} title={c}
          onClick={() => { const n = hexToHsv(c); emit(n[0], n[1], n[2]); commit(); }} />)}
      </div>
    </div>
  );
}

/** Colour chip that opens the picker in a popover. */
export function ColorSwatch({ label, value, onChange, onCommit, className, children, bare, style }: {
  label: string; value: string; onChange: (hex: string) => void; onCommit?: (hex: string) => void; className?: string; children?: ReactNode;
  /** skip the default chip frame, for triggers styled by their parent */
  bare?: boolean; style?: CSSProperties;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  return (
    <Popover.Root onOpenChange={(open) => { if (open) setContainer(trigger.current?.closest<HTMLElement>('[data-app-modal]') ?? null); }}>
      <Popover.Trigger ref={trigger} style={style} className={`${bare ? '' : 'cx-swatch-btn'} ${className ?? ''}`} aria-label={`${label}: ${value}`} title={`${label}: ${value}`}>
        {children ?? <span className="cx-swatch-chip" style={{ background: value }} />}
      </Popover.Trigger>
      <Popover.Portal container={container ?? undefined}>
        <Popover.Positioner sideOffset={6} positionMethod="fixed" className="cx-picker-position" collisionPadding={8}>
          <Popover.Popup className="cx-picker-popup" aria-label={label}>
            <ColorPicker value={value} onChange={onChange} onCommit={onCommit} />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** Label plus colour chip, for forms. */
export function ColorField({ label, value, onChange, onCommit }: { label: string; value: string; onChange: (hex: string) => void; onCommit?: (hex: string) => void }) {
  return <span className="cx-color-field"><span>{label}</span><ColorSwatch label={label} value={value} onChange={onChange} onCommit={onCommit} /></span>;
}
