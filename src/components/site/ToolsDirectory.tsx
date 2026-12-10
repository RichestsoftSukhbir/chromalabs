'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowUpRight, FileText, Images, Search, Sparkles, SwatchBook, Repeat2 } from 'lucide-react';
import { toolGroups, tools } from '@/content/tools';
import { conversions, formatHubs } from '@/content/converters';
import { imageFormats } from '@/lib/image-formats';
import { ConversionLinks } from './ConverterLinks';

const groupIcons = { ai: Sparkles, images: Images, convert: Repeat2, photo: SwatchBook, pdf: FileText };
const popularConverters = new Set(['image-converter', 'raw-to-jpg', 'png-to-webp', 'heic-to-jpg', 'jpg-to-png', 'svg-to-png']);
const previousAnchors: Record<string, string> = {
  'resize-image': 'resize', 'photo-histogram': 'exposure', 'color-palette-from-image': 'palette', 'xmp-viewer': 'xmp',
};

export function ToolsDirectory() {
  const [query, setQuery] = useState('');
  const search = query.trim().toLowerCase();
  const terms = search ? search.split(/\s+/) : [];
  const filtered = tools.filter(({ name, intro, title, slug }) => {
    const description = `${name} ${title} ${intro} ${slug}`.toLowerCase();
    return terms.every((term) => description.includes(term));
  });

  return <>
    <label className="tools-search"><Search aria-hidden="true" size={19} /><span className="sr-only">Find a tool</span>
      <input type="search" placeholder="Find a tool" value={query} onChange={(event) => setQuery(event.target.value)} />
    </label>
    {!search && <nav className="tools-category-links" aria-label="Tool categories">
      {toolGroups.map(({ id, label }) => <a key={id} href={`#${id}`}>{label}</a>)}
    </nav>}
    {search && <p className="tools-search-status" role="status">{filtered.length === 0 ? 'No tools match your search.' : `${filtered.length} ${filtered.length === 1 ? 'tool' : 'tools'} found`}</p>}
    <div className="tools-catalog">
      {toolGroups.map(({ id, label, description }) => {
        const entries = filtered.filter(({ group, slug }) => group === id && (search || id !== 'convert' || popularConverters.has(slug)));
        if (!entries.length) return null;
        const GroupIcon = groupIcons[id];
        return <section key={id} id={id} className="tools-category" aria-labelledby={`tools-${id}`}>
          <header><GroupIcon aria-hidden="true" size={22} /><div><h2 id={`tools-${id}`}>{label}</h2><p>{description}</p></div></header>
          <ul>{entries.map(({ slug, name, intro }) => <li key={slug} id={previousAnchors[slug]}>
            <Link href={`/tools/${slug}`} className="tools-catalog-card">
              <span><strong>{name}</strong><span>{intro}</span></span><ArrowUpRight aria-hidden="true" size={17} />
            </Link>
          </li>)}</ul>
          {id === 'convert' && !search && <div className="tools-format-directory">
            <h3>All image conversions</h3>
            <p>Pick an output format, then choose your input. Every pair opens a dedicated converter.</p>
            {formatHubs.map(({ format, slug }) => {
              const entries = conversions.filter(({ output }) => output === format);
              return <details key={format} open={format === 'png'}>
                <summary>Convert to {imageFormats[format].label}<span>{entries.length} input formats</span></summary>
                <Link className="tools-format-hub-link" href={`/tools/${slug}`}>Open {imageFormats[format].label} converter <ArrowUpRight aria-hidden="true" size={14} /></Link>
                <ConversionLinks entries={entries} output={format} />
              </details>;
            })}
          </div>}
        </section>;
      })}
    </div>
  </>;
}
