import { describe, expect, it } from 'vitest';
import { AI_TOOLS, FREE_FEATURES, PLAN_COMPARISON, PRO_FEATURES } from '@/lib/billing/plans';
import { PRO_TOOLS } from '@/lib/billing/use-pro';

describe('plan definitions', () => {
  it('gates every Pro AI tool with a real Pro check', () => {
    for (const t of AI_TOOLS) if (t.tier === 'Pro' && 'gate' in t) expect(Object.keys(PRO_TOOLS)).toContain(t.gate);
  });

  it('never lists the same AI tool as both Free and Pro', () => {
    const free = new Set<string>(AI_TOOLS.filter((t) => t.tier === 'Free').map((t) => t.name));
    expect(AI_TOOLS.filter((t) => t.tier === 'Pro').some((t) => free.has(t.name))).toBe(false);
    // the Pro list must not claim the free cutout tool
    expect(PRO_FEATURES.join(' ').toLowerCase()).not.toMatch(/background removal|remove background/);
    expect(FREE_FEATURES.join(' ').toLowerCase()).toContain('remove background');
  });

  it('keeps background removal free in the comparison table', () => {
    const rows = PLAN_COMPARISON.map((r) => r);
    const proOnly = rows.filter((r) => r.free === '—').map((r) => r.pro.toLowerCase()).join(' ');
    expect(proOnly.includes('remove background')).toBe(false);
    expect(rows.some((r) => r.free.toLowerCase().includes('remove background'))).toBe(true);
  });
});
