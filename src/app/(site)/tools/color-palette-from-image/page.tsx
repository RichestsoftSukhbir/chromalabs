import type { Metadata } from 'next';
import { PaletteExtractor } from '@/components/site/Tools';
import { ToolLanding } from '@/components/site/ToolLanding';

export const metadata: Metadata = {
  title: 'Color Palette From Image – Get HEX Codes',
  description: 'Extract a color palette from an image and copy HEX codes privately in your browser. Useful for photography, branding, and color grading references.',
};

export default function ColorPalettePage() {
  return <ToolLanding eyebrow="Color reference tool" title="Color palette from image – get HEX codes" intro="Find the dominant colors in a reference photo and copy their HEX values for a moodboard, brand palette, or photography color grade." steps={['Choose an image or try a sample photo.', 'Let ChromaLab analyze its dominant colors locally.', 'Copy HEX codes and use them as grading references.']} formats="JPEG, PNG, WebP, and other image formats your browser can decode. Large images are downsampled in memory so the tool stays fast." faqs={[{ question: 'Can I extract a palette from a photo?', answer: 'Yes. The extractor finds representative colors from the image and returns reusable HEX values.' }, { question: 'Is my image stored?', answer: 'No. Palette extraction happens locally in your browser and the image stays on your device.' }]}><PaletteExtractor /></ToolLanding>;
}
