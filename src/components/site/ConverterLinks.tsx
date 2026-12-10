import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { conversions, type Conversion } from '@/content/converters';
import { imageFormats, type ImageOutput } from '@/lib/image-formats';

export function ConversionLinks({ entries, output, source }: { entries: readonly Conversion[]; output?: ImageOutput; source?: Conversion['source'] }) {
  return <ul className="conversion-links">
    {entries.map(({ source, output, slug }) => <li key={slug}>
      <Link href={`/tools/${slug}`}>{imageFormats[source].label} to {imageFormats[output].label}<ArrowUpRight aria-hidden="true" size={14} /></Link>
    </li>)}
    {(output === 'png' || output === 'jpeg') && <li>
      <Link href={`/tools/pdf-to-${imageFormats[output].slug}`}>PDF to {imageFormats[output].label}<ArrowUpRight aria-hidden="true" size={14} /></Link>
    </li>}
    {source && ['jpeg', 'png', 'webp', 'heic', 'tiff', 'svg'].includes(source) && <li>
      <Link href={`/tools/${imageFormats[source].slug}-to-pdf`}>{imageFormats[source].label} to PDF<ArrowUpRight aria-hidden="true" size={14} /></Link>
    </li>}
  </ul>;
}

export function MoreConversions({ source, output, current }: { source?: Conversion['source']; output?: ImageOutput; current: string }) {
  const sameOutput = output ? conversions.filter((entry) => entry.output === output && entry.slug !== current) : [];
  const sameInput = source ? conversions.filter((entry) => entry.source === source && entry.slug !== current) : [];

  return <>
    {output && sameOutput.length > 0 && <section aria-labelledby="more-convert-to">
      <header className="conversion-section-heading">
        <div><h2 id="more-convert-to">Convert other formats to {imageFormats[output].label}</h2><p>Choose the converter for the file you are starting with.</p></div>
        {source && <Link href={`/tools/${imageFormats[output].slug}-converter`}>Open {imageFormats[output].label} converter</Link>}
      </header>
      <ConversionLinks entries={sameOutput} output={output} />
    </section>}
    {source && sameInput.length > 0 && <section aria-labelledby="more-convert-from">
      <header className="conversion-section-heading">
        <div><h2 id="more-convert-from">Convert {imageFormats[source].label} to another format</h2><p>Choose a different output for your {imageFormats[source].label} files.</p></div>
      </header>
      <ConversionLinks entries={sameInput} source={source} />
    </section>}
  </>;
}
