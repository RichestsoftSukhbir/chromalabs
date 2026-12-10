import { conversions, conversionEntry, formatHubs, formatHubEntry } from './converters';
import type { ImageOutput, ImageSource } from '@/lib/image-formats';

export const toolGroups = [
  { id: 'ai', label: 'AI photo tools', description: 'On-device AI for cutouts and enhancement. Photos never leave your browser.' },
  { id: 'images', label: 'Image utilities', description: 'Prepare images for the web, email, and uploads.' },
  { id: 'convert', label: 'Format converters', description: 'Change file formats while keeping your files on your device.' },
  { id: 'photo', label: 'Photo & color', description: 'Read exposure, extract colors, and inspect camera files and presets.' },
  { id: 'pdf', label: 'PDF tools', description: 'Create, combine, and rearrange document pages.' },
] as const;

export type ToolGroup = typeof toolGroups[number]['id'];
export type PdfOperation = 'create' | 'merge' | 'split' | 'organize' | 'edit' | 'png' | 'jpeg';
type Engine =
  | { kind: 'image'; mode: 'convert' | 'compress' | 'resize'; source?: ImageSource; output?: ImageOutput }
  | { kind: 'pdf'; operation: PdfOperation; imageSource?: ImageSource }
  | { kind: 'histogram' | 'palette' | 'xmp' | 'bgremove' | 'enhance' };

export type ToolEntry = {
  slug: string;
  group: ToolGroup;
  name: string;
  title: string;
  intro: string;
  engine: Engine;
  steps: readonly string[];
  guide: { title: string; text: string };
  faqs: readonly { question: string; answer: string }[];
};

const convertSteps = (input: string, output: string, setting: string) => [
  `Choose one or more ${input} files.`,
  setting,
  `Convert and download the ${output} files individually or in a ZIP.`,
];
const emailSize = 'Compare the original and output file sizes before downloading. Lower quality trades detail for smaller files.';
const staticFrames = 'Use a still image. Animated files are converted as a single frame.';
const localFiles = { question: 'Are my files uploaded?', answer: 'File processing runs in your browser. The tool does not send your input files to ChromaLab.' };

const featuredTools: readonly ToolEntry[] = [
  {
    slug: 'background-remover', group: 'ai', name: 'AI background remover', title: 'Free AI background remover',
    intro: 'Remove the background from a photo of a person, pet or product in seconds. The AI runs in your browser, so the photo is never uploaded.',
    engine: { kind: 'bgremove' },
    steps: ['Drop a photo or try the sample.', 'The AI finds the subject and cleans the old background color out of the edges.', 'Keep it transparent or pick a white, colored or blurred background, then download PNG or JPG.'],
    guide: { title: 'Get the cleanest cutout', text: 'Photos where the subject is in focus and clearly separated from the background give the crispest edges. Fine hair works best against a plain background. For tricky spots, choose Refine in Compose to paint on the mask.' },
    faqs: [
      { question: 'Is the background remover free?', answer: 'Yes. AI background removal is free, with no watermark and no sign-in.' },
      { question: 'Are my photos uploaded?', answer: 'No. The AI model downloads to your browser once and runs on your device. Your photo is never sent to ChromaLab or anyone else.' },
      { question: 'Why is the first run slower?', answer: 'The first time, the browser downloads the AI model (about 44 to 115 MB depending on your device). After that it is cached and starts quickly.' },
    ],
  },
  {
    slug: 'image-enhancer', group: 'ai', name: 'AI image enhancer', title: 'Free AI image enhancer',
    intro: 'Fix dull light and color casts, clean noise, sharpen details and upscale small photos 2× with AI, right in your browser.',
    engine: { kind: 'enhance' },
    steps: ['Drop a photo or try the sample.', 'Compare the enhanced result with the original using the slider.', 'Adjust the strength or switch steps on and off, then download.'],
    guide: { title: 'What the enhancer changes', text: 'It sets black and white points from the photo itself, neutralises color casts, adds gentle contrast and vibrance, smooths noise while keeping edges, and sharpens fine detail. AI upscale doubles the resolution of photos up to 1600 px using a trained super-resolution model.' },
    faqs: [
      { question: 'Will it change my original?', answer: 'No. You download a new file; the original stays untouched.' },
      { question: 'Are my photos uploaded?', answer: 'No. Everything runs in your browser, including the AI upscaler.' },
      { question: 'Why is AI upscale limited to smaller photos?', answer: 'Upscaling runs on your device. Photos up to 1600 px on the long side double in a reasonable time; larger photos already have enough resolution for most uses.' },
    ],
  },
  {
    slug: 'compress-image', group: 'images', name: 'Compress image', title: 'Image compressor',
    intro: 'Make photos smaller for websites, email attachments, and upload limits. Keep the original pixel dimensions and compare file sizes before downloading.',
    engine: { kind: 'image', mode: 'compress', output: 'webp' },
    steps: ['Choose the images you want to compress.', 'Choose JPG or WebP and set the quality.', 'Compare the before and after file sizes, then download.'],
    guide: { title: 'Reduce file size while keeping the same dimensions', text: 'A 2,000 px photo still measures 2,000 px after compression. Start around 80% quality, then inspect fine detail and compare bytes. If an already optimized image grows, try WebP or lower quality. For a strict pixel limit, use Resize Image.' },
    faqs: [{ question: 'Does compression always make an image smaller?', answer: 'No. Re-encoding an already compressed image can increase its size. The results show the actual byte difference for each file.' }, { question: 'Which format keeps transparency?', answer: 'Choose WebP to retain transparent pixels. JPG fills them with the selected background color.' }, localFiles],
  },
  {
    slug: 'resize-image', group: 'images', name: 'Resize image', title: 'Image resizer',
    intro: 'Fit photos inside a pixel limit for a profile, portfolio, or web page. Resize several images in one pass while preserving their proportions.',
    engine: { kind: 'image', mode: 'resize', output: 'jpeg' },
    steps: ['Add one or more images.', 'Set the longest edge in pixels and choose an output format.', 'Check the output dimensions and download the files.'],
    guide: { title: 'Use the longest edge to preserve proportions', text: 'A 4,000 × 3,000 image resized to a 1,200 px longest edge becomes 1,200 × 900. Matching both a fixed width and a fixed height may require cropping first. Use Studio if you need to crop to a specific shape.' },
    faqs: [{ question: 'Can I resize portrait and landscape files together?', answer: 'Yes. The longest edge can be the width or height of each individual image.' }, { question: 'Will the resizer enlarge my image?', answer: 'No. If the longest edge is already smaller than your chosen limit, the original dimensions are kept.' }, localFiles],
  },
  {
    slug: 'image-converter', group: 'convert', name: 'Image converter', title: 'Image format converter',
    intro: 'Convert camera photos and web images to JPG, PNG, WebP, TIFF, GIF, BMP, or ICO. Process a batch locally and download the converted files together.',
    engine: { kind: 'image', mode: 'convert' },
    steps: ['Choose image files, including supported camera RAW files.', 'Choose an output format and adjust quality where available.', 'Convert and save individual files or a ZIP.'],
    guide: { title: 'Choose the output format for the job', text: 'Use JPG for broad compatibility, PNG for crisp graphics and transparency, WebP for compact web assets, and TIFF when a workflow specifically requires it. The converter renders a new image at its decoded dimensions without copying original metadata.' },
    faqs: [{ question: 'What can I convert?', answer: 'Open JPG, PNG, WebP, TIFF, GIF, BMP, ICO, AVIF, HEIC, SVG, PSD, JFIF, and supported camera RAW files. Available outputs are JPG, PNG, WebP, TIFF, GIF, BMP, and ICO.' }, { question: 'Can I convert mixed image formats together?', answer: 'Yes. All successfully decoded files in a batch use the selected output format.' }, localFiles],
  },
  {
    slug: 'raw-to-jpg', group: 'convert', name: 'RAW to JPG', title: 'RAW to JPG converter',
    intro: 'Turn camera RAW files into shareable JPG photos directly in your browser. Convert a batch or open Studio first to adjust exposure and color.',
    engine: { kind: 'image', mode: 'convert', source: 'raw', output: 'jpeg' },
    steps: convertSteps('camera RAW', 'JPG', 'Set JPEG quality for the rendered photo.'),
    guide: { title: 'Use JPEG for sharing and keep your RAW original', text: 'A RAW file contains camera sensor data. The converter renders it into a JPEG that ordinary apps can open, using default RAW decoding. Keep the original for future edits and use Studio for more control before export.' },
    faqs: [{ question: 'Which camera files can I convert?', answer: 'Common extensions include DNG, CR2, CR3, NEF, ARW, RAF, ORF, and RW2. Support depends on the camera and its RAW variant.' }, { question: 'Does converting change the original RAW file?', answer: 'No. The tool downloads a new JPEG and leaves your original in place.' }, localFiles],
  },
  {
    slug: 'png-to-jpg', group: 'convert', name: 'PNG to JPG', title: 'PNG to JPG converter',
    intro: 'Convert PNG images to JPEG for services that require JPG. Choose the color that replaces any transparent pixels.',
    engine: { kind: 'image', mode: 'convert', source: 'png', output: 'jpeg' },
    steps: convertSteps('PNG', 'JPG', 'Pick JPEG quality and the background color for transparent areas.'),
    guide: { title: 'Choose a background before flattening transparency', text: 'JPEG has no alpha channel. A white background works for most documents, while matching a website’s background can make formerly transparent edges less obvious. Keep the PNG if you may need to preserve transparency later.' },
    faqs: [{ question: 'What happens to the transparent background?', answer: 'It is filled with the color you select before conversion.' }, { question: 'Is JPG always smaller than PNG?', answer: 'Photos often compress well as JPEG. Flat graphics may already be compact as PNG, so check the displayed size.' }, localFiles],
  },
  {
    slug: 'png-to-webp', group: 'convert', name: 'PNG to WebP', title: 'PNG to WebP converter',
    intro: 'Convert PNG graphics and screenshots to WebP in your browser. Keep transparent areas while choosing the quality of the new image.',
    engine: { kind: 'image', mode: 'convert', source: 'png', output: 'webp' },
    steps: convertSteps('PNG', 'WebP', 'Choose the quality and keep the original pixel dimensions.'),
    guide: { title: 'Prepare transparent graphics for the web', text: 'WebP stores transparent pixels, so overlays and icons can use the same transparent cutout as the PNG. Check crisp edges and small text after conversion, and keep the original PNG as an editing source.' },
    faqs: [{ question: 'Is this lossless WebP?', answer: 'This tool uses your browser’s quality-controlled WebP encoder. Keep the original PNG when exact pixel values matter.' }, { question: 'Will a transparent PNG stay transparent?', answer: 'Yes. The WebP output keeps the image’s alpha channel.' }, localFiles],
  },
  {
    slug: 'jpg-to-png', group: 'convert', name: 'JPG to PNG', title: 'JPG to PNG converter',
    intro: 'Save JPEG photos or graphics as PNG for design and editing workflows that require a lossless output format.',
    engine: { kind: 'image', mode: 'convert', source: 'jpeg', output: 'png' },
    steps: convertSteps('JPG or JPEG', 'PNG', 'Convert at the decoded size. PNG has no lossy quality setting.'),
    guide: { title: 'Use PNG when saving the next editing step', text: 'A PNG stores the decoded pixels without another lossy compression pass. It may be larger than your JPG, and image detail already lost in the original JPEG cannot be recovered during conversion.' },
    faqs: [{ question: 'Does this remove a JPG background?', answer: 'No. The output is a PNG containing the same opaque image.' }, { question: 'Do the dimensions change?', answer: 'The output keeps the decoded dimensions and applies the orientation read by the browser.' }, localFiles],
  },
  {
    slug: 'jpg-to-webp', group: 'convert', name: 'JPG to WebP', title: 'JPG to WebP converter',
    intro: 'Prepare JPEG photos for web delivery by converting them to quality-controlled WebP files in your browser.',
    engine: { kind: 'image', mode: 'convert', source: 'jpeg', output: 'webp' },
    steps: convertSteps('JPG or JPEG', 'WebP', 'Choose WebP quality and convert at the original decoded size.'),
    guide: { title: 'Check detail after a second round of compression', text: 'Your JPG has already been compressed. Re-encoding with WebP can save bytes, but the effect depends on the original. Check edges, skin texture, and gradients before replacing a live website asset.' },
    faqs: [{ question: 'Does WebP always reduce filesize?', answer: emailSize }, { question: 'Can I keep the JPG as a fallback?', answer: 'Yes. This tool creates a separate file. The source JPEG stays on your device.' }, localFiles],
  },
  {
    slug: 'webp-to-jpg', group: 'convert', name: 'WebP to JPG', title: 'WebP to JPG converter',
    intro: 'Make a JPEG copy of a WebP image for forms, editors, and printers that accept JPG.',
    engine: { kind: 'image', mode: 'convert', source: 'webp', output: 'jpeg' },
    steps: convertSteps('WebP', 'JPG', 'Set JPEG quality and the color for any transparent areas.'),
    guide: { title: 'Export a still JPEG for compatibility', text: 'A JPEG is a single, opaque image. The converter fills transparent areas with your selected color and saves one frame from animated input. Preserve the WebP when you need transparency or animation.' },
    faqs: [{ question: 'Does an animated WebP stay animated?', answer: staticFrames }, { question: 'Can I keep a transparent background?', answer: 'JPG does not support transparency. Choose WebP to PNG if you want to preserve it.' }, localFiles],
  },
  {
    slug: 'webp-to-png', group: 'convert', name: 'WebP to PNG', title: 'WebP to PNG converter',
    intro: 'Turn WebP files into PNG images for editing, presentations, and other workflows that need PNG with transparency.',
    engine: { kind: 'image', mode: 'convert', source: 'webp', output: 'png' },
    steps: convertSteps('WebP', 'PNG', 'Convert the decoded image and preserve any transparency.'),
    guide: { title: 'Carry transparent pixels into an editing workflow', text: 'PNG is useful when an editor or export workflow expects a transparent raster image. Expect some output files to be larger, especially if the WebP was already heavily compressed.' },
    faqs: [{ question: 'Will transparent areas be kept?', answer: 'Yes. PNG preserves alpha transparency from a supported WebP image.' }, { question: 'Does it convert animations?', answer: staticFrames }, localFiles],
  },
  {
    slug: 'photo-histogram', group: 'photo', name: 'Photo histogram', title: 'Online photo histogram',
    intro: 'Check where a photo’s brightness and color values fall. Explore shadows, highlights, and individual RGB channels without uploading an image.',
    engine: { kind: 'histogram' },
    steps: ['Open a photo or try the built-in sample.', 'Switch between brightness, red, green, and blue.', 'Read the clipping estimates and use the suggestions to plan an edit.'],
    guide: { title: 'Read the shape of a histogram', text: 'The left side represents darker values and the right side brighter values. A pile-up at either edge can indicate clipping, but the scene matters. Compare the color channels to spot a clipped channel that the brightness view might hide.' },
    faqs: [{ question: 'Does a histogram tell me if a photo looks good?', answer: 'It describes pixel values. Use the preview and your intent to decide whether the shadows or highlights need an adjustment.' }, { question: 'Can I check a RAW photo?', answer: 'Yes, for supported camera files. The histogram measures the decoded image.' }, localFiles],
  },
  {
    slug: 'color-palette-from-image', group: 'photo', name: 'Color palette extractor', title: 'Color palette from image',
    intro: 'Find dominant colors in an image and copy the HEX codes for a moodboard, website, or photo grade.',
    engine: { kind: 'palette' },
    steps: ['Open a reference image or try the sample.', 'Review the swatches and their relative coverage.', 'Copy HEX codes for the colors you want to reuse.'],
    guide: { title: 'Build a palette from a reference photo', text: 'Large areas often dominate the extracted palette. Crop a reference first if you want the palette to focus on a smaller subject, such as a jacket or sign. Use several swatches as starting points and check contrast when applying them to text.' },
    faqs: [{ question: 'What is a HEX color?', answer: 'A hexadecimal RGB value such as #47686D identifies a color you can use in CSS and most design tools.' }, { question: 'Can I choose colors from a small detail?', answer: 'Crop to the detail in Studio first, export it, and then extract colors from the crop.' }, localFiles],
  },
  {
    slug: 'xmp-viewer', group: 'photo', name: 'XMP preset viewer', title: 'XMP preset viewer',
    intro: 'Open a Lightroom or Camera Raw XMP preset, inspect its recorded settings, and save supported adjustments as a ChromaLab recipe.',
    engine: { kind: 'xmp' },
    steps: ['Choose a Lightroom or Camera Raw .xmp preset up to 1 MB.', 'Compare mapped controls with the raw settings and unsupported adjustments.', 'Save the mapped settings to your local Studio Library.'],
    guide: { title: 'Understand what a photo preset changes', text: 'XMP presets describe editing settings such as tone, color, and detail. Inspect the original values before applying a look, and review the unsupported list for effects that ChromaLab cannot reproduce.' },
    faqs: [{ question: 'Will a converted preset look identical?', answer: 'Rendering can differ. Camera profiles, proprietary settings, and unsupported adjustments can change the result.' }, { question: 'Does the viewer edit my original preset?', answer: 'No. It reads your preset and can save a separate ChromaLab recipe.' }, localFiles],
  },
  {
    slug: 'jpg-to-pdf', group: 'pdf', name: 'JPG to PDF', title: 'JPG to PDF converter',
    intro: 'Combine photos or scans into one PDF. Put the images in reading order and save one image per page.',
    engine: { kind: 'pdf', operation: 'create' },
    steps: ['Add JPG or PNG images in any order.', 'Move images up or down and choose A4 or US Letter.', 'Download the combined PDF.'],
    guide: { title: 'Package scans for forms and attachments', text: 'The images scale down to fit the chosen page size while keeping their proportions. For a readable document, start from clear, correctly oriented scans and use enough resolution for the smallest text.' },
    faqs: [{ question: 'Can I combine several images?', answer: 'Yes. Each selected image becomes its own page in the order shown.' }, { question: 'Will text in a scan become searchable?', answer: 'The PDF contains the images. The converter does not perform text recognition.' }, localFiles],
  },
  {
    slug: 'merge-pdf', group: 'pdf', name: 'Merge PDF', title: 'Merge PDF files',
    intro: 'Combine multiple PDFs into one document. Arrange the source files before saving your merged copy.',
    engine: { kind: 'pdf', operation: 'merge' },
    steps: ['Add at least two unlocked PDF files.', 'Arrange the documents in the desired sequence.', 'Merge and download a single PDF.'],
    guide: { title: 'Put documents and attachments in reading order', text: 'Every page from the first file is copied before pages from the next file. Page sizes can vary in the output. Use Organize PDF after merging if you need to rearrange individual pages.' },
    faqs: [{ question: 'Can I merge password-protected PDFs?', answer: 'Open and unlock protected files in a viewer before using this tool.' }, { question: 'Are digital signatures preserved?', answer: 'The result is a new document. Use the signed originals when you need their signatures or interactive features.' }, localFiles],
  },
  {
    slug: 'split-pdf', group: 'pdf', name: 'Split PDF', title: 'Split PDF and extract pages',
    intro: 'Download selected pages in a new PDF, or export every page as a separate PDF inside a ZIP.',
    engine: { kind: 'pdf', operation: 'split' },
    steps: ['Open one unlocked PDF.', 'Enter page numbers or ranges like 1-3, 7, or choose separate files.', 'Download the extracted PDF or ZIP of individual pages.'],
    guide: { title: 'Share only the section you need', text: 'Extract a chapter, attachment, or a few pages for review. Page numbers start at one and follow the order in the PDF, which may differ from printed page numbers. Check the output before sharing.' },
    faqs: [{ question: 'Can I extract nonconsecutive pages?', answer: 'Yes. Use a comma-separated list such as 2, 5-8, 11.' }, { question: 'Will the original PDF lose its pages?', answer: 'No. Extraction creates a separate download.' }, localFiles],
  },
  {
    slug: 'reorder-pdf-pages', group: 'pdf', name: 'Organize PDF', title: 'Reorder PDF pages',
    intro: 'Move or remove individual pages in a PDF and download a clean copy in the order shown.',
    engine: { kind: 'pdf', operation: 'organize' },
    steps: ['Open one unlocked PDF.', 'Use the move controls to change page order and remove unwanted pages.', 'Save the reordered PDF.'],
    guide: { title: 'Fix scan order or remove blank pages', text: 'Each row identifies the page by its original position. Move the cover to the front, group related pages, or remove empty pages. Restore the original order any time before exporting.' },
    faqs: [{ question: 'Can I remove pages too?', answer: 'Yes. Keep at least one page in the document before saving.' }, { question: 'Can I merge several documents first?', answer: 'Use Merge PDF, then open the merged file here to arrange individual pages.' }, localFiles],
  },
  {
    slug: 'pdf-editor', group: 'pdf', name: 'PDF editor', title: 'PDF editor for text annotations',
    intro: 'Add text overlays such as a note, label, or caption to pages of an unlocked PDF. Place each annotation and save a new copy.',
    engine: { kind: 'pdf', operation: 'edit' },
    steps: ['Open a PDF and choose a page.', 'Enter annotation text, adjust the position and text size, and add it to the page.', 'Download the annotated copy.'],
    guide: { title: 'Add a visible note to an existing PDF page', text: 'Use annotations for review labels, dates, or short instructions. They are added as visible PDF text. Editing existing text, filling form fields, and removing sensitive content require different operations.' },
    faqs: [{ question: 'Can I replace text already in the PDF?', answer: 'This editor adds new text overlays. It leaves existing PDF content in place.' }, { question: 'Can I use this to redact a PDF?', answer: 'No. Use dedicated redaction software that removes the underlying content, then verify the result before sharing.' }, { question: 'What text is supported?', answer: 'The built-in font supports English and other Western Latin characters. Unsupported characters are reported before export.' }, localFiles],
  },
  ...([
    { slug: 'image-to-pdf', name: 'Image to PDF', focus: 'mixed images', source: undefined },
    { slug: 'png-to-pdf', name: 'PNG to PDF', focus: 'PNG graphics and screenshots', source: 'png' },
    { slug: 'webp-to-pdf', name: 'WebP to PDF', focus: 'WebP photos and graphics', source: 'webp' },
    { slug: 'heic-to-pdf', name: 'HEIC to PDF', focus: 'HEIC and HEIF phone photos', source: 'heic' },
    { slug: 'tiff-to-pdf', name: 'TIFF to PDF', focus: 'TIFF scans and photographs', source: 'tiff' },
    { slug: 'svg-to-pdf', name: 'SVG to PDF', focus: 'self-contained SVG drawings', source: 'svg' },
  ] as const).map(({ slug, name, focus, source }): ToolEntry => ({
    slug, name, title: `${name} converter`, group: 'pdf',
    intro: `Preview and arrange ${focus}, then combine them into one printable PDF with one image per page.`,
    engine: { kind: 'pdf', operation: 'create', imageSource: source },
    steps: [`Choose ${focus} and preview the selections.`, 'Reorder the images and choose A4 or US Letter.', 'Download the PDF when the page order looks right.'],
    guide: { title: `Prepare ${focus} for a PDF`, text: source === 'svg'
      ? 'SVG graphics are rasterized for the PDF. Keep the SVG if you need editable paths. Embed fonts and artwork in your original file so linked assets are not missing.'
      : 'Each image is centered on a page and scaled to fit with margins. For receipts, slides, and other documents with small text, start with a clean image that is easy to read in the preview.' },
    faqs: [
      { question: 'Can I rearrange images before downloading?', answer: 'Yes. Use the up and down controls next to any thumbnail. The PDF follows the displayed order.' },
      { question: 'Does this preserve editable text?', answer: 'The PDF contains image pages. It does not add a searchable text layer or retain SVG paths.' },
      { question: 'What happens to extra frames or scan pages?', answer: 'This tool uses one decoded image per file. For an animated image, multiframe photo, or multipage TIFF, only one image is placed on the page.' },
      localFiles,
    ],
  })),
  ...(['png', 'jpeg'] as const).map((operation): ToolEntry => {
    const format = operation === 'png' ? 'PNG' : 'JPG';
    return {
      slug: `pdf-to-${format.toLowerCase()}`, group: 'pdf', name: `PDF to ${format}`, title: `PDF to ${format} converter`,
      intro: `Preview an unlocked PDF and export its pages as ${format} images on your device. Choose individual pages or export the entire document.`,
      engine: { kind: 'pdf', operation },
      steps: ['Choose an unlocked PDF and check the page preview.', 'Select all pages or enter specific page numbers and ranges.', `Download a ${format} file for a single page or a ZIP for several pages.`],
      guide: { title: `When to export PDF pages as ${format}`, text: operation === 'png' ? 'PNG works well for slides, diagrams, and small text because its compression preserves rendered pixels. Use the PDF original for selecting text or keeping links.' : 'JPG is convenient for photo-heavy pages or upload services requiring a JPEG. Use the PDF original to keep searchable text and vector detail.' },
      faqs: [{ question: 'Does the exported image still contain selectable text?', answer: 'No. Each page is rendered as an image on a white background. The source PDF remains unchanged.' }, { question: 'What size are the output images?', answer: 'Pages render at up to 144 DPI, with the longest edge capped at 4,096 pixels for large pages.' }, localFiles],
    };
  }),

];

const featuredSlugs = new Set(featuredTools.map(({ slug }) => slug));
export const tools: readonly ToolEntry[] = [
  ...featuredTools,
  ...formatHubs.map(({ format, slug }) => formatHubEntry(format, slug)),
  ...conversions.filter(({ slug }) => !featuredSlugs.has(slug)).map(conversionEntry),
];
