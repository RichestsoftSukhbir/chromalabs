import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { tools } from '@/content/tools';
import { ToolLanding } from '@/components/site/ToolLanding';
import { ImageUtility } from '@/components/site/ImageUtility';
import { PdfUtility } from '@/components/site/PdfUtility';
import { ExposureInspector } from '@/components/site/PhotoTools';
import { PaletteExtractor, XmpInspector } from '@/components/site/Tools';
import { BackgroundRemoverTool, ImageEnhancerTool } from '@/components/site/AiTools';

export function generateStaticParams() {
  return tools.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<'/tools/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  const tool = tools.find((item) => item.slug === slug);
  if (!tool) notFound();
  const url = `/tools/${slug}`;
  return {
    title: tool.title,
    description: tool.intro,
    alternates: { canonical: url },
    openGraph: { type: 'website', siteName: 'ChromaLab', title: tool.title, description: tool.intro, url },
    twitter: { card: 'summary', title: tool.title, description: tool.intro },
  };
}

export default async function StandaloneTool({ params }: PageProps<'/tools/[slug]'>) {
  const { slug } = await params;
  const tool = tools.find((item) => item.slug === slug);
  if (!tool) notFound();
  const engine = tool.engine;

  return <ToolLanding tool={tool}>
    {engine.kind === 'image' && <ImageUtility key={slug} mode={engine.mode} source={engine.source} output={engine.output} />}
    {engine.kind === 'pdf' && <PdfUtility key={slug} operation={engine.operation} imageSource={engine.imageSource} />}
    {engine.kind === 'histogram' && <ExposureInspector />}
    {engine.kind === 'palette' && <PaletteExtractor />}
    {engine.kind === 'xmp' && <XmpInspector />}
    {engine.kind === 'bgremove' && <BackgroundRemoverTool />}
    {engine.kind === 'enhance' && <ImageEnhancerTool />}
  </ToolLanding>;
}
