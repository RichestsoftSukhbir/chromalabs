import { imageFormats, inspectImageFormat, outputFormats, sourceFormats, type ImageOutput, type ImageSource } from '@/lib/image-formats';
import type { ToolEntry } from './tools';

export type Conversion = { source: ImageSource; output: ImageOutput; slug: string };
export const formatHubs = outputFormats.map((format) => ({ format, slug: `${imageFormats[format].slug}-converter` }));

export const conversions: readonly Conversion[] = sourceFormats.flatMap((source) => {
  const inputs = inspectImageFormat(source);
  const targets = inputs.raw ? outputFormats.slice(0, 4) : outputFormats;
  return targets.filter((output) => output !== source)
    .map((output) => ({ source, output, slug: `${inputs.slug}-to-${imageFormats[output].slug}` }));
});

const outputSettings: Record<ImageOutput, string> = {
  jpeg: 'Set JPEG quality and pick a background color for transparent areas.',
  png: 'Keep the decoded image size or cap the longest edge. PNG has no lossy quality slider.',
  webp: 'Choose WebP quality and compare the output size against the original.',
  tiff: 'Convert to an 8-bit TIFF or set a smaller maximum edge for delivery.',
  gif: 'Create a still GIF. Review the reduced color palette and transparency before downloading.',
  bmp: 'Choose a background color for transparent areas. The result is a 24-bit bitmap.',
  ico: 'Choose an icon size. Rectangular artwork is centered on a transparent square.',
};

const exportAdvice: Record<ImageOutput, string> = {
  jpeg: 'For photographs, start near 85% quality. Review dark gradients and high-contrast edges before lowering quality for a smaller attachment. Choose the background first if the input has transparent pixels.',
  png: 'Use PNG when preserving the decoded pixels and transparent edges matters. A photo can become larger even when its dimensions stay fixed. If an upload has a size limit, resize the image before exporting.',
  webp: 'Start at a medium-high quality for web photos, then compare the preview and bytes. Keep fine lettering and texture in view when deciding whether a smaller file is worth lowering quality.',
  tiff: 'Confirm that the receiving app accepts 8-bit TIFF. Keep the camera or scan original when the recipient needs several pages, an embedded print profile, or higher-bit-depth pixels.',
  gif: 'Simple graphics with a few flat colors usually survive GIF palette reduction better than smooth gradients. Resize to the intended display size before judging legibility.',
  bmp: 'Confirm that the destination accepts a standard 24-bit Windows bitmap. Uncompressed BMP size depends mostly on the pixel dimensions, so set an output size if a device has a strict filesize limit.',
  ico: 'Choose 32 or 48 pixels for a small site icon, or a larger square for workflows that request one. Inspect the silhouette at the target size and leave breathing room around the artwork.',
};

export function conversionEntry({ source, output, slug }: Conversion): ToolEntry {
  const input = inspectImageFormat(source);
  const target = imageFormats[output];
  const name = `${input.label} to ${target.label}`;
  return {
    slug, name, group: 'convert', title: `${name} converter`,
    intro: `Convert ${input.label} files to ${target.label} directly in your browser, with image previews and batch downloads.`,
    engine: { kind: 'image', mode: 'convert', source, output },
    steps: [`Choose one or more ${input.label} files (${input.extensions.slice(0, 4).map((ext) => '.' + ext).join(', ')}).`, outputSettings[output], `Convert and download the ${target.label} files individually or in a ZIP.`],
    guide: { title: `Recommended settings for ${name}`, text: `${target.use} ${exportAdvice[output]}` },
    faqs: [
      { question: `Which ${input.label} files can I use?`, answer: `${input.extensions.length <= 4 ? input.extensions.map((ext) => '.' + ext).join(', ') + ' are accepted extensions.' : 'Common camera RAW extensions such as .dng, .cr3, .nef, and .arw are accepted.'}${input.raw ? ' Decoder support depends on the camera model and capture mode.' : ' Open a preview to check that your file decodes before exporting.'}` },
      { question: `Can I resize ${input.label} during conversion?`, answer: output === 'ico' ? 'Choose an icon size from 32 to 256 pixels. The artwork stays proportional and is centered on the square.' : 'Yes. Enable Resize output and enter a longest edge in pixels. The converter preserves proportions and keeps smaller images at their original size.' },
      { question: `Can I convert several ${input.label} files at once?`, answer: `Yes. Add up to 20 images, then save each ${target.label} file or download the converted batch in a ZIP. The original files stay on your device.` },
      { question: 'Does conversion keep camera metadata?', answer: 'The tool renders a new image without copying the original EXIF, IPTC, or XMP metadata. Keep the source file if you need that information.' },
    ],
  };
}

export function formatHubEntry(format: ImageOutput, slug: string): ToolEntry {
  const target = imageFormats[format];
  return {
    slug, name: `${target.label} converter`, title: `${target.label} converter`, group: 'convert',
    intro: `Convert supported photos, graphics, and camera RAW files to ${target.label}. Find a dedicated converter by input format or try a mixed batch here.`,
    engine: { kind: 'image', mode: 'convert', output: format },
    steps: ['Add one or more images in supported formats.', outputSettings[format], `Save the ${target.label} files individually or as a ZIP.`],
    guide: { title: `When to use ${target.label}`, text: target.description + ' ' + target.use },
    faqs: [
      { question: `What can I convert to ${target.label}?`, answer: `Use the converter directory on this page to find working ${target.label} presets for photos, web graphics, and supported camera files.` },
      { question: `What happens during ${target.label} export?`, answer: target.check },
      { question: 'Are files uploaded?', answer: 'The browser decodes, previews, and converts your files on your device. Each download is a new copy.' },
    ],
  };
}
