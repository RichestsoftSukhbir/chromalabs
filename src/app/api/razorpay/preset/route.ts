import { NextRequest } from 'next/server';
import { hasProAccess } from '@/lib/billing/access';
import { toChromaFile } from '@/lib/recipe/files';
import { applyPartial, defaultRecipe } from '@/lib/recipe/recipe';
import { LABS } from '@/lib/billing/labs';

export async function GET(request: NextRequest) {
  const lab = LABS.find(({ id }) => id === request.nextUrl.searchParams.get('lab'));
  if (!lab) return new Response(null, { status: 404 });
  if (!(await hasProAccess())) return new Response(null, { status: 403 });
  return new Response(toChromaFile(lab.preset, applyPartial(defaultRecipe(), lab.recipe), 'ChromaLab'), { headers: {
    'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="${lab.id}.chroma"`, 'Cache-Control': 'private, no-store',
  } });
}
