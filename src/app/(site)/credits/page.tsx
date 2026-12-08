import type { Metadata } from 'next';
import Image from 'next/image';
import { SAMPLE_LICENSE, SCENES } from '@/lib/scenes';

export const metadata: Metadata = { title: 'Sample photos', description: 'Where ChromaLab’s unedited sample photos come from.' };

export default function CreditsPage() {
  return (
    <div className="mx-auto flex max-w-[1200px] flex-col gap-8 px-5 pt-12 md:px-8 md:pt-16">
      <div className="flex max-w-[44rem] flex-col gap-3">
        <h1 className="text-[32px] font-medium leading-[1.15] tracking-[-0.01em]">Sample photos</h1>
        <p className="text-[15px] leading-[24px] text-fg-2">
          Every sample is a real camera RAW file from raw.pixls.us, a public archive of RAW files released under CC0. They are developed neutrally, with the camera’s own white balance and no contrast, saturation or look added, so you see exactly what a photo looks like before grading. Flat, a little dull, sometimes with a color cast: the starting point every photographer works from.
        </p>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {SCENES.map((s) => (
          <li key={s.id} className="flex flex-col overflow-hidden rounded-2xl border border-line bg-panel">
            <Image src={s.src} alt={s.note} width={480} height={320} sizes="(min-width: 1024px) 280px, (min-width: 640px) 50vw, 100vw" className="aspect-[3/2] w-full object-cover" />
            <div className="flex flex-col gap-1 p-4">
              <span className="text-[15px] font-medium">{s.name}</span>
              <span className="text-[13px] text-fg-2">{s.camera}</span>
              <a href={s.source} target="_blank" rel="noreferrer" className="mono text-[12px] text-fg-3 underline-offset-4 hover:text-fg hover:underline">{SAMPLE_LICENSE} · original RAW</a>
            </div>
          </li>
        ))}
      </ul>
      <section className="max-w-[44rem] border-t border-line pt-5 text-sm text-fg-2" aria-labelledby="converter-software">
        <h2 id="converter-software" className="mb-2 text-lg font-medium text-fg">Converter software</h2>
        <p>ChromaLab uses <a className="underline" href="https://github.com/hoppergee/heic-to">heic-to and libheif</a> for local HEIC decoding and <a className="underline" href="https://github.com/mozilla/pdf.js">Mozilla PDF.js</a> for PDF previews. Source code and license terms are available from their projects.</p>
      </section>
    </div>
  );
}
