import type { Metadata } from 'next';
import { PresetGallery } from '@/components/site/PresetGallery';

export const metadata: Metadata = { title: 'Photo Presets – Free and Premium Color Grading Looks', description: 'Preview free and premium photo presets for RAW editing in your browser. Try cinematic, film, polar, neon, desert, and editorial color grades privately.' };

export default function PresetsPage() {
  return (
    <div className="mx-auto flex max-w-[1200px] flex-col gap-8 px-5 pt-12 md:px-8 md:pt-16">
      <div className="flex max-w-[40rem] flex-col gap-3">
        <h1 className="text-[32px] font-medium leading-[1.15] tracking-[-0.01em]">Photo presets for RAW color grading</h1>
        <p className="text-[15px] leading-[24px] text-fg-2">Preview free starter looks and premium collections such as Polar, Velvet, Sage Film, Neon Night, and Desert Light. Each look is a readable recipe, not a filter.</p>
      </div>
      <PresetGallery />
    </div>
  );
}
