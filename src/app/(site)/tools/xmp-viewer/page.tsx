import type { Metadata } from 'next';
import { XmpInspector } from '@/components/site/Tools';
import { ToolLanding } from '@/components/site/ToolLanding';

export const metadata: Metadata = {
  title: 'XMP File Viewer – See Lightroom Preset Settings',
  description: 'View Lightroom and Camera Raw XMP preset settings privately in your browser. See supported adjustments and save mapped settings as a ChromaLab preset.',
};

export default function XmpViewerPage() {
  return <ToolLanding eyebrow="Preset inspection" title="XMP file viewer – see Lightroom preset settings" intro="Drop an XMP preset into ChromaLab to inspect its adjustments, identify settings that can be reproduced, and save the mapped recipe locally." steps={['Choose an .xmp preset exported from Lightroom or Camera Raw.', 'Review mapped and unsupported settings.', 'Save the supported recipe to your local ChromaLab presets.']} formats="Lightroom and Camera Raw XMP preset files up to 1 MB. Unsupported vendor-specific settings are shown instead of being silently changed." faqs={[{ question: 'What is an XMP file?', answer: 'XMP is a metadata file used by Adobe applications to store photo or preset adjustments such as exposure, tone, color, and curves.' }, { question: 'Does the viewer upload my preset?', answer: 'No. The file is read locally in your browser. It is not sent to ChromaLab.' }]}><XmpInspector /></ToolLanding>;
}
