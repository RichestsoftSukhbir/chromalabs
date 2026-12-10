'use client';

import { use } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { AssignmentRunner } from '@/components/learn/AssignmentRunner';
import { getUnit } from '@/content/course';

export function AssignmentPage({ params }: { params: Promise<{ unit: string }> }) {
  const { unit } = use(params);
  const project = useSearchParams().get('project');
  const router = useRouter();
  const valid = !!getUnit(unit);
  useEffect(() => { if (!valid || !project) router.replace(valid ? `/learn/${unit}?step=assignment` : '/learn'); }, [valid, project, unit, router]);
  if (!valid || !project) return null;
  return <AssignmentRunner key={project} unitId={unit} projectId={project} />;
}
