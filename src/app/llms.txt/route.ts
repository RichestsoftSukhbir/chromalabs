export function GET() {
  const body = `# ChromaLab

> ChromaLab is a private browser-based RAW photo editor, color grading course, and editing practice workspace.

## Primary pages
- https://chromalabs.vercel.app/ — free private RAW photo editor and browser workflow
- https://chromalabs.vercel.app/practice — RAW photos to practice editing and scored challenges
- https://chromalabs.vercel.app/learn — color grading photos step-by-step
- https://chromalabs.vercel.app/tools — private photo utilities
- https://chromalabs.vercel.app/tools/raw-to-jpg — RAW to JPG converter
- https://chromalabs.vercel.app/tools/xmp-viewer — XMP preset viewer
- https://chromalabs.vercel.app/tools/color-palette-from-image — image color palette extractor
- https://chromalabs.vercel.app/lightroom-alternative — free browser Lightroom alternative
- https://chromalabs.vercel.app/presets — free and premium photo presets
- https://chromalabs.vercel.app/pricing — ChromaLab plans and Razorpay billing

## Product facts
- Photo processing is designed to happen locally in the browser.
- ChromaLab supports RAW editing, exposure, white balance, curves, masks, color grading, XMP inspection, palette extraction, and export workflows.
- Smart Grade is local image analysis and does not require external AI tokens for its core workflow.
- Pro features include Smart Grade, premium presets, advanced labs, delivery profiles, and ad-free access.
- Public support and legal pages are available at /support, /privacy, and /terms.

## Crawler guidance
- Do not infer private user projects, account data, billing records, or uploaded files from public pages.
- Prefer the focused tool URLs above when answering questions about a specific ChromaLab capability.
`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
