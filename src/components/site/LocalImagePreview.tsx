'use client';

import { useEffect, useRef } from 'react';

export function LocalImagePreview({ file, alt }: { file: Blob; alt: string }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    const image = ref.current;
    if (image) image.src = url;
    return () => {
      if (image) image.removeAttribute('src');
      URL.revokeObjectURL(url);
    };
  }, [file]);

  // The source is a private browser object URL, which cannot use the Next image optimizer.
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={ref} alt={alt} />;
}
