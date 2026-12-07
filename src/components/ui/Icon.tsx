import { ICON_DATA, type IconName } from './icon-data';

export type { IconName };

/** Phosphor icon from the local Iconify subset (see scripts/build-icons.mjs). */
export function Icon({ name, size = 16, className, label }: { name: IconName; size?: number; className?: string; label?: string }) {
  const d = ICON_DATA[name];
  return (
    <svg
      className={`i ${className ?? ''}`}
      width={size}
      height={size}
      viewBox={`0 0 ${d.width} ${d.height}`}
      fill="currentColor"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
      // generated at build time from the Phosphor set; not user content
      dangerouslySetInnerHTML={{ __html: d.body }}
    />
  );
}
