export const dockEdges = ['left', 'right', 'top', 'bottom'] as const;
export type DockEdge = typeof dockEdges[number];
export const panelGroups = [
  'navigator', 'histogram', 'info', 'color', 'swatches', 'brush', 'character', 'properties', 'adjustments',
  'layers', 'channels', 'paths', 'history', 'groups',
] as const;
export type PanelGroup = typeof panelGroups[number];

/** A stack of panels shown as tabs, like a Photoshop panel group. */
export type PanelStack = {
  id: string;
  tabs: PanelGroup[];
  active: PanelGroup;
  /** Collapsed to its tab strip. */
  folded?: boolean;
  /** Shown as icons in the dock's icon bar instead of a full panel. */
  iconic?: boolean;
  /** Height in a side dock, width in a top or bottom dock. */
  size?: number;
};

export type WorkspaceLayout = {
  tools: DockEdge;
  docks: Record<DockEdge, PanelStack[]>;
  dockSizes: Partial<Record<DockEdge, number>>;
};

export const panelNames: Record<PanelGroup, string> = {
  navigator: 'Navigator', histogram: 'Histogram', info: 'Info', color: 'Color', swatches: 'Swatches',
  brush: 'Brush', character: 'Character', properties: 'Properties', adjustments: 'Adjustments',
  layers: 'Layers', channels: 'Channels', paths: 'Paths', history: 'History', groups: 'Groups',
};

let counter = 0;
const stackId = () => `s${Date.now().toString(36)}${(counter++).toString(36)}`;
const stack = (tabs: PanelGroup[], extra: Partial<PanelStack> = {}): PanelStack => ({ id: stackId(), tabs, active: tabs[0], ...extra });

export const defaultWorkspace = (): WorkspaceLayout => ({
  tools: 'left',
  docks: {
    left: [stack(['groups'], { size: 220 })],
    right: [
      stack(['color', 'swatches'], { iconic: true }),
      stack(['brush'], { iconic: true }),
      stack(['character'], { iconic: true }),
      stack(['info', 'histogram'], { iconic: true }),
      stack(['navigator', 'history'], { size: 210 }),
      stack(['adjustments'], { size: 112 }),
      stack(['properties'], { size: 220 }),
      stack(['layers', 'channels', 'paths']),
    ],
    top: [],
    bottom: [],
  },
  dockSizes: { left: 220 },
});

/** Starting layouts, like Photoshop's Window > Workspace presets. */
export const workspacePresets: { id: string; label: string; make: () => WorkspaceLayout }[] = [
  { id: 'essentials', label: 'Essentials', make: defaultWorkspace },
  { id: 'painting', label: 'Painting', make: () => ({
    tools: 'left',
    docks: {
      left: [stack(['brush'], { size: 320 }), stack(['color', 'swatches'])],
      right: [stack(['navigator', 'info'], { iconic: true }), stack(['history'], { iconic: true }), stack(['properties', 'adjustments'], { size: 240 }), stack(['layers', 'channels'])],
      top: [], bottom: [],
    },
    dockSizes: { left: 260 },
  }) },
  { id: 'photography', label: 'Photography', make: () => ({
    tools: 'left',
    docks: {
      left: [],
      right: [
        stack(['color', 'swatches'], { iconic: true }), stack(['brush'], { iconic: true }), stack(['groups', 'paths'], { iconic: true }),
        stack(['navigator'], { size: 200 }), stack(['histogram', 'info'], { size: 150 }), stack(['adjustments'], { size: 112 }),
        stack(['properties'], { size: 240 }), stack(['layers', 'channels', 'history']),
      ],
      top: [], bottom: [],
    },
    dockSizes: { right: 300 },
  }) },
  { id: 'minimal', label: 'Minimal', make: () => ({
    tools: 'left',
    docks: {
      left: [],
      right: [stack(['navigator', 'histogram', 'info'], { iconic: true }), stack(['properties', 'adjustments'], { iconic: true }), stack(['color', 'swatches', 'brush'], { iconic: true }), stack(['layers', 'history', 'groups'])],
      top: [], bottom: [],
    },
    dockSizes: { right: 260 },
  }) },
];

export const horizontalDock = (edge: DockEdge) => edge === 'top' || edge === 'bottom';

export function findPanel(layout: WorkspaceLayout, panel: PanelGroup) {
  for (const edge of dockEdges) {
    const index = layout.docks[edge].findIndex((s) => s.tabs.includes(panel));
    if (index >= 0) return { edge, index, stack: layout.docks[edge][index] };
  }
  return null;
}

export function findStack(layout: WorkspaceLayout, id: string) {
  for (const edge of dockEdges) {
    const index = layout.docks[edge].findIndex((s) => s.id === id);
    if (index >= 0) return { edge, index, stack: layout.docks[edge][index] };
  }
  return null;
}

export const isShown = (layout: WorkspaceLayout, panel: PanelGroup) => !!findPanel(layout, panel);

function mapDocks(layout: WorkspaceLayout, fn: (stacks: PanelStack[], edge: DockEdge) => PanelStack[]): WorkspaceLayout {
  const docks = { ...layout.docks };
  for (const edge of dockEdges) docks[edge] = fn(layout.docks[edge], edge);
  return { ...layout, docks };
}

/** Takes a panel out of whatever stack holds it. Empty stacks disappear. */
export function removePanel(layout: WorkspaceLayout, panel: PanelGroup): WorkspaceLayout {
  return mapDocks(layout, (stacks) => stacks.flatMap((s) => {
    if (!s.tabs.includes(panel)) return [s];
    const tabs = s.tabs.filter((t) => t !== panel);
    if (!tabs.length) return [];
    return [{ ...s, tabs, active: s.active === panel ? tabs[Math.max(0, s.tabs.indexOf(panel) - 1)] : s.active }];
  }));
}

export type DockTarget = { edge: DockEdge; before?: string } | { into: string };

/** Moves one panel: into another stack as a tab, or out into its own stack. */
export function dockPanel(layout: WorkspaceLayout, panel: PanelGroup, target: DockTarget): WorkspaceLayout {
  const from = findPanel(layout, panel);
  if ('into' in target) {
    if (from?.stack.id === target.into) return updateStack(layout, target.into, { active: panel, folded: false });
    const next = removePanel(layout, panel);
    return mapDocks(next, (stacks) => stacks.map((s) => s.id === target.into ? { ...s, tabs: [...s.tabs, panel], active: panel, folded: false } : s));
  }
  if (from && from.stack.tabs.length === 1) return moveStack(layout, from.stack.id, target.edge, target.before);
  const next = removePanel(layout, panel);
  return insertStack(next, stack([panel]), target.edge, target.before);
}

function insertStack(layout: WorkspaceLayout, item: PanelStack, edge: DockEdge, before?: string): WorkspaceLayout {
  const stacks = [...layout.docks[edge]];
  const at = before ? stacks.findIndex((s) => s.id === before) : -1;
  stacks.splice(at < 0 ? stacks.length : at, 0, item);
  return { ...layout, docks: { ...layout.docks, [edge]: stacks } };
}

/** Moves a whole stack to another dock, or reorders it inside one. */
export function moveStack(layout: WorkspaceLayout, id: string, edge: DockEdge, before?: string): WorkspaceLayout {
  const from = findStack(layout, id);
  if (!from || before === id) return layout;
  const keepSize = horizontalDock(from.edge) === horizontalDock(edge);
  const item = { ...from.stack, size: keepSize ? from.stack.size : undefined };
  const next = mapDocks(layout, (stacks) => stacks.filter((s) => s.id !== id));
  return insertStack(next, item, edge, before);
}

export function updateStack(layout: WorkspaceLayout, id: string, patch: Partial<PanelStack>): WorkspaceLayout {
  return mapDocks(layout, (stacks) => stacks.map((s) => s.id === id ? { ...s, ...patch } : s));
}

export function closeStack(layout: WorkspaceLayout, id: string): WorkspaceLayout {
  return mapDocks(layout, (stacks) => stacks.filter((s) => s.id !== id));
}

/** Shows a hidden panel next to the panels it ships with, or in the right dock. */
export function showPanel(layout: WorkspaceLayout, panel: PanelGroup): WorkspaceLayout {
  const found = findPanel(layout, panel);
  if (found) return updateStack(layout, found.stack.id, { active: panel, folded: false, iconic: false });
  const home = defaultWorkspace();
  const partners = dockEdges.flatMap((e) => home.docks[e]).find((s) => s.tabs.includes(panel))?.tabs ?? [];
  for (const partner of partners) {
    const at = findPanel(layout, partner);
    if (at) return mapDocks(layout, (stacks) => stacks.map((s) => s.id === at.stack.id ? { ...s, tabs: [...s.tabs, panel], active: panel, folded: false } : s));
  }
  const right = layout.docks.right;
  const firstFull = right.findIndex((s) => !s.iconic);
  return insertStack(layout, stack([panel], { size: 220 }), 'right', firstFull >= 0 ? right[firstFull].id : undefined);
}

export function togglePanel(layout: WorkspaceLayout, panel: PanelGroup): WorkspaceLayout {
  const found = findPanel(layout, panel);
  if (!found) return showPanel(layout, panel);
  // a panel behind another tab is brought forward instead of being closed
  if (found.stack.active !== panel || found.stack.folded || found.stack.iconic) return updateStack(layout, found.stack.id, { active: panel, folded: false, iconic: false });
  return removePanel(layout, panel);
}

/** Reads a saved layout, dropping unknown panels and duplicates. */
export function restoreWorkspace(saved: Partial<WorkspaceLayout> | undefined): WorkspaceLayout {
  const defaults = defaultWorkspace();
  if (!saved?.docks) return defaults;
  const seen = new Set<PanelGroup>();
  const docks = { left: [], right: [], top: [], bottom: [] } as Record<DockEdge, PanelStack[]>;
  for (const edge of dockEdges) {
    for (const s of saved.docks[edge] ?? []) {
      const tabs: PanelGroup[] = [];
      for (const t of s.tabs ?? []) if (panelGroups.includes(t) && !seen.has(t)) { seen.add(t); tabs.push(t); }
      if (!tabs.length) continue;
      docks[edge].push({ ...s, id: s.id || stackId(), tabs, active: tabs.includes(s.active) ? s.active : tabs[0] });
    }
  }
  const tools = dockEdges.includes(saved.tools as DockEdge) ? saved.tools as DockEdge : 'left';
  return { tools, docks, dockSizes: { ...saved.dockSizes } };
}
