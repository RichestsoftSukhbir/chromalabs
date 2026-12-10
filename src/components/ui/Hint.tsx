'use client';

import { useRef, useState, type ReactElement, type ReactNode } from 'react';
import { Tooltip } from '@base-ui/react/tooltip';

export function HintProvider({ children }: { children: ReactNode }) {
  return <Tooltip.Provider delay={420} closeDelay={70}>{children}</Tooltip.Provider>;
}

export function Hint({ text, children, side = 'bottom' }: {
  text: ReactNode;
  children: ReactElement;
  side?: 'top' | 'bottom' | 'left' | 'right';
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [container, setContainer] = useState<HTMLElement | undefined>();
  return (
    <Tooltip.Root onOpenChange={(open) => { if (open) setContainer(trigger.current?.closest<HTMLElement>('dialog, .slideshow') ?? undefined); }}>
      <Tooltip.Trigger ref={trigger} render={children} />
      <Tooltip.Portal container={container}>
        <Tooltip.Positioner positionMethod="fixed" side={side} sideOffset={7} className="hint-position">
          <Tooltip.Popup className="hint-popup">{text}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
