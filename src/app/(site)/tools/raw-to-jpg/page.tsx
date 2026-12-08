import type { Metadata } from 'next';
import { PhotoResizer } from '@/components/site/PhotoTools';
import { ToolLanding } from '@/components/site/ToolLanding';

export const metadata: Metadata = {
  title: 'RAW to JPG Converter – Free, No Upload',
  description: 'Convert RAW photos to JPG privately in your browser. Resize and export camera files without uploading them to a server.',
};

export default function RawToJpgPage() {
  return <ToolLanding eyebrow="RAW export tool" title="RAW to JPG converter – free, no upload" intro="Turn a camera RAW photo into a shareable JPG in your browser. ChromaLab processes the file locally, with resize and quality controls for a clean export." steps={['Choose a RAW photo or try the sample image.', 'Select JPG, output size, and quality.', 'Download the converted image when processing finishes.']} formats="Common camera RAW files supported by ChromaLab, plus JPEG, PNG, TIFF, and WebP where your browser can decode them. Try your camera model before converting a full batch." faqs={[{ question: 'Is this RAW to JPG converter private?', answer: 'Yes. The conversion runs in your browser and the original file is not uploaded by this tool.' }, { question: 'Can I resize the JPG during conversion?', answer: 'Yes. Choose a long-edge size or enter a custom size, then set JPG quality before downloading.' }]}><PhotoResizer /></ToolLanding>;
}
