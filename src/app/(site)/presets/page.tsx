import type { Metadata } from 'next';
import { PresetGallery } from '@/components/site/PresetGallery';

export const metadata: Metadata = { title: 'Presets', description: 'Starter looks and your own presets, previewed on test scenes or your own photo.' };

export default function PresetsPage() {
  return (
    <div className="mx-auto flex max-w-[1200px] flex-col gap-8 px-5 pt-12 md:px-8 md:pt-16">
      <div className="flex max-w-[40rem] flex-col gap-3">
        <h1 className="text-[32px] font-medium leading-[1.15] tracking-[-0.01em]">Presets</h1>
        <p className="text-[15px] leading-[24px] text-fg-2">Each look is a readable recipe, not a filter. Open one in the studio to see every setting, change its amount, or take it apart.</p>
      </div>
      <PresetGallery />
    </div>
  );
}
