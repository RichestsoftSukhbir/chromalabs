import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight, ChevronDown, Layers, ShieldCheck } from 'lucide-react';
import { tools, toolGroups, type ToolEntry } from '@/content/tools';
import { formatHubs } from '@/content/converters';
import { imageFormats } from '@/lib/image-formats';
import { MoreConversions } from './ConverterLinks';

export function ToolLanding({ tool, children }: { tool: ToolEntry; children: ReactNode }) {
  const group = toolGroups.find(({ id }) => id === tool.group)!;
  const related = tools.filter(({ group, slug }) => group === tool.group && slug !== tool.slug).slice(0, 4);
  const engine = tool.engine.kind === 'image' && tool.engine.mode === 'convert' ? tool.engine : null;
  const source = engine?.source && imageFormats[engine.source];
  const target = engine?.output && imageFormats[engine.output];
  const faqs = [...tool.faqs];
  if (source && target && faqs.length < 4) {
    faqs.push({ question: `Can I resize during ${tool.name} conversion?`, answer: 'Yes. Enable Resize output to cap the longest edge while keeping the original proportions. ICO uses its dedicated square icon-size control.' });
  }

  return (
    <article className="site-frame tool-landing">
      <nav className="utility-breadcrumb" aria-label="Breadcrumb">
        <Link href="/tools">All tools</Link><span aria-hidden="true">/</span>
        <Link href={`/tools#${group.id}`}>{group.label}</Link>
        {source && target && <><span aria-hidden="true">/</span><Link href={`/tools/${target.slug}-converter`}>{target.label} converter</Link></>}
      </nav>
      <header className="utility-header">
        <div><h1>{tool.title}</h1><p>{tool.intro}</p></div>
        <span className="utility-private"><ShieldCheck aria-hidden="true" size={17} /> Files stay on your device</span>
      </header>
      <div className="utility-layout">
        <section className="utility-panel" aria-label={tool.title} data-clarity-mask="True">
          {engine && <div className="conversion-workspace-heading">
            <span>{source?.label ?? 'Images'}</span><ArrowRight aria-hidden="true" size={17} /><span>{target?.label ?? 'Choose output'}</span>
            <small><Layers aria-hidden="true" size={15} /> Batch conversion</small>
          </div>}
          {children}
        </section>
        <aside className="utility-sidebar">
          <section className="utility-instructions" aria-labelledby="tool-instructions-heading">
            <h2 id="tool-instructions-heading">{source && target ? `How to convert ${source.label} to ${target.label}` : 'How to use it'}</h2>
            <ol>{tool.steps.map((step) => <li key={step}>{step}</li>)}</ol>
          </section>
          {engine && <section className="utility-instructions utility-other-formats" aria-labelledby="choose-conversion-heading">
            <h2 id="choose-conversion-heading">Browse by output format</h2>
            <ul>{formatHubs.map(({ format, slug }) => <li key={slug}><Link href={`/tools/${slug}`}>{imageFormats[format].label}</Link></li>)}</ul>
          </section>}
        </aside>
      </div>
      <div className="utility-reading">
        <section aria-labelledby="tool-guide-heading"><h2 id="tool-guide-heading">{tool.guide.title}</h2><p>{tool.guide.text}</p></section>
        {source && target && <section aria-labelledby="tool-formats-heading">
          <h2 id="tool-formats-heading">About {source.label} and {target.label}</h2>
          <div className="conversion-format-pair">
            <article><h3>{source.label} input</h3><p>{source.description}</p><p>{source.check}</p></article>
            <article><h3>{target.label} output</h3><p>{target.description}</p><p>{target.check}</p></article>
          </div>
        </section>}
        {engine && <section aria-labelledby="tool-results-heading">
          <h2 id="tool-results-heading">Check your converted files</h2>
          <div className="conversion-results-notes">
            <div><h3>Compare the previews</h3><p>Open the thumbnail to compare the original with the converted result. Look at text edges, gradients, and transparency where they matter.</p></div>
            <div><h3>Check dimensions and file size</h3><p>Review the pixel dimensions and byte counts on each result. For a strict upload limit, run the finished file through the <Link href="/tools/compress-image">image compressor</Link>.</p></div>
            <div><h3>Keep the original</h3><p>Downloads are new files. Preserve the source when you need its original metadata, camera data, layers, animation, or higher bit depth.</p></div>
          </div>
        </section>}
        <section aria-labelledby="tool-faq-heading" className="utility-faq">
          <h2 id="tool-faq-heading">Frequently asked questions</h2>
          {faqs.map(({ question, answer }) => <details key={question}>
            <summary>{question}<ChevronDown aria-hidden="true" size={17} /></summary><p>{answer}</p>
          </details>)}
        </section>
        {engine && <MoreConversions source={engine.source} output={engine.output} current={tool.slug} />}
        {related.length > 0 && !target && <section aria-labelledby="related-tools-heading">
          <h2 id="related-tools-heading">Related tools</h2>
          <ul className="utility-related">{related.map(({ slug, name }) => <li key={slug}><Link href={`/tools/${slug}`}>{name}<ArrowRight aria-hidden="true" size={15} /></Link></li>)}</ul>
        </section>}
      </div>
    </article>
  );
}
