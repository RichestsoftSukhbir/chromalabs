import { describe, expect, it } from 'vitest';
import {
  closeStack, defaultWorkspace, dockPanel, findPanel, isShown, moveStack, panelGroups, removePanel, restoreWorkspace, showPanel, togglePanel,
  workspacePresets, type WorkspaceLayout,
} from '@/lib/compose/workspace-layout';

const all = (w: WorkspaceLayout) => Object.values(w.docks).flat().flatMap((s) => s.tabs);

describe('workspace layout', () => {
  it('places every panel exactly once in the default and preset layouts', () => {
    expect(all(defaultWorkspace()).sort()).toEqual([...panelGroups].sort());
    for (const preset of workspacePresets) expect(new Set(all(preset.make())).size).toBe(all(preset.make()).length);
  });

  it('moves a panel into another tab group and makes it the front tab', () => {
    const w = defaultWorkspace();
    const layers = findPanel(w, 'layers')!.stack;
    const next = dockPanel(w, 'history', { into: layers.id });
    const target = findPanel(next, 'history')!.stack;
    expect(target.id).toBe(layers.id);
    expect(target.active).toBe('history');
    expect(findPanel(next, 'navigator')!.stack.tabs).toEqual(['navigator']);
    expect(all(next).filter((p) => p === 'history')).toHaveLength(1);
  });

  it('tears a tab out into its own group on another edge', () => {
    const next = dockPanel(defaultWorkspace(), 'channels', { edge: 'left' });
    expect(next.docks.left.at(-1)!.tabs).toEqual(['channels']);
    expect(findPanel(next, 'layers')!.stack.tabs).toEqual(['layers', 'paths']);
  });

  it('moves and reorders whole stacks, dropping sizes only across orientations', () => {
    const w = defaultWorkspace();
    const props = findPanel(w, 'properties')!.stack;
    const nav = findPanel(w, 'navigator')!.stack;
    const reordered = moveStack(w, props.id, 'right', nav.id);
    const ids = reordered.docks.right.map((s) => s.id);
    expect(ids.indexOf(props.id)).toBe(ids.indexOf(nav.id) - 1);
    expect(findPanel(moveStack(w, props.id, 'left'), 'properties')!.stack.size).toBe(220);
    expect(findPanel(moveStack(w, props.id, 'bottom'), 'properties')!.stack.size).toBeUndefined();
  });

  it('closes panels and groups, and shows them again next to their usual partners', () => {
    const w = defaultWorkspace();
    const closed = removePanel(w, 'histogram');
    expect(isShown(closed, 'histogram')).toBe(false);
    const back = showPanel(closed, 'histogram');
    expect(findPanel(back, 'histogram')!.stack.tabs).toEqual(['info', 'histogram']);
    const groups = findPanel(w, 'groups')!.stack;
    expect(isShown(closeStack(w, groups.id), 'groups')).toBe(false);
  });

  it('toggles a buried tab to the front before closing it', () => {
    const w = defaultWorkspace();
    const front = togglePanel(w, 'paths');
    expect(findPanel(front, 'paths')!.stack.active).toBe('paths');
    expect(isShown(togglePanel(front, 'paths'), 'paths')).toBe(false);
  });

  it('restores a saved layout without unknown panels or duplicates', () => {
    const saved = { tools: 'right', dockSizes: {}, docks: {
      left: [{ id: 'a', tabs: ['layers', 'bogus', 'layers'], active: 'bogus' }],
      right: [{ id: 'b', tabs: ['layers', 'history'], active: 'history' }], top: [], bottom: [],
    } } as unknown as WorkspaceLayout;
    const w = restoreWorkspace(saved);
    expect(w.tools).toBe('right');
    expect(w.docks.left[0]).toMatchObject({ tabs: ['layers'], active: 'layers' });
    expect(w.docks.right[0].tabs).toEqual(['history']);
  });
});
