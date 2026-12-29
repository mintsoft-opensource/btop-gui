export const COLUMNS = 12;
export const ROWS = 12;
export const GAP = 9;
const MIN_ROW = 26;
const MAX_HEIGHT = 24;
const MAX_Y = 500;

interface WidgetSpec {
  label: string;
  w: number;
  h: number;
  minW: number;
  minH: number;
}

const tile = (label: string): WidgetSpec => ({ label, w: 3, h: 4, minW: 2, minH: 3 });
const list = (label: string): WidgetSpec => ({ label, w: 4, h: 4, minW: 3, minH: 2 });

export const WIDGETS = {
  cpu: tile('CPU'),
  memory: tile('MEMORY'),
  gpu: tile('GPU'),
  disk: tile('DISK'),
  network: tile('NETWORK'),
  battery: tile('BATTERY'),
  events: { label: 'EVENTS', w: 6, h: 3, minW: 3, minH: 2 },
  processes: { label: 'PROCESSES', w: 6, h: 9, minW: 5, minH: 4 },
  cores: list('CPU CORES'),
  volumes: list('VOLUMES'),
  interfaces: list('INTERFACES'),
  sensors: list('SENSORS'),
  topCpu: list('TOP CPU'),
  topMemory: list('TOP MEMORY'),
  system: list('SYSTEM'),
} satisfies Record<string, WidgetSpec>;

export function rowHeight(available: number): number {
  return Math.max(MIN_ROW, (available - GAP * (ROWS - 1)) / ROWS);
}

export type WidgetId = keyof typeof WIDGETS;
export const WIDGET_IDS = Object.keys(WIDGETS) as WidgetId[];

export interface LayoutItem {
  id: WidgetId;
  x: number;
  y: number;
  w: number;
  h: number;
}

const TILES: WidgetId[] = ['cpu', 'memory', 'gpu', 'disk', 'network', 'battery'];

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const overlaps = (a: LayoutItem, b: LayoutItem) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const byPosition = (a: LayoutItem, b: LayoutItem) => a.y - b.y || a.x - b.x;
const hits = (item: LayoutItem, placed: LayoutItem[]) => placed.some((other) => overlaps(item, other));

function drop(item: LayoutItem, placed: LayoutItem[]): LayoutItem {
  let y = item.y;
  while (hits({ ...item, y }, placed)) y++;
  return { ...item, y };
}

function fit(item: LayoutItem): LayoutItem {
  const { minW, minH } = WIDGETS[item.id];
  const w = clamp(item.w, minW, COLUMNS);
  return { id: item.id, x: clamp(item.x, 0, COLUMNS - w), y: clamp(item.y, 0, MAX_Y), w, h: clamp(item.h, minH, MAX_HEIGHT) };
}

export function readingOrder(layout: LayoutItem[]): LayoutItem[] {
  return [...layout].sort(byPosition);
}

export function compact(layout: LayoutItem[]): LayoutItem[] {
  const placed: LayoutItem[] = [];
  for (const item of readingOrder(layout)) {
    let next = drop(item, placed);
    while (next.y > 0 && !hits({ ...next, y: next.y - 1 }, placed)) next = { ...next, y: next.y - 1 };
    placed.push(next);
  }
  return placed;
}

function pushAround(fixed: LayoutItem, others: LayoutItem[]): LayoutItem[] {
  const placed = [fixed];
  for (const item of readingOrder(others)) placed.push(drop(item, placed));
  return compact(placed);
}

export function moveItem(layout: LayoutItem[], id: WidgetId, x: number, y: number): LayoutItem[] {
  const item = layout.find((entry) => entry.id === id);
  if (!item) return layout;
  const target = fit({ ...item, x, y });
  const twin = layout.find(
    (other) => other.id !== id && other.w === item.w && other.h === item.h && Math.abs(other.x - target.x) * 2 <= item.w && Math.abs(other.y - target.y) * 2 <= item.h,
  );
  if (twin) {
    return compact(layout.map((entry) => (entry === item ? { ...item, x: twin.x, y: twin.y } : entry === twin ? { ...twin, x: item.x, y: item.y } : entry)));
  }
  const others = compact(layout.filter((entry) => entry !== item));
  for (const other of others) {
    if (overlaps(target, other) && target.y >= other.y + other.h / 2) target.y = other.y + other.h;
  }
  return pushAround(target, others);
}

export function resizeItem(layout: LayoutItem[], id: WidgetId, w: number, h: number): LayoutItem[] {
  const item = layout.find((entry) => entry.id === id);
  if (!item) return layout;
  const next = fit({ ...item, w: Math.min(w, COLUMNS - item.x), h });
  return pushAround(next, layout.filter((entry) => entry !== item));
}

export function nudge(layout: LayoutItem[], id: WidgetId, dx: number, dy: number): LayoutItem[] {
  const item = layout.find((entry) => entry.id === id);
  if (!item) return layout;
  for (let step = 1; step <= MAX_HEIGHT; step++) {
    const next = moveItem(layout, id, item.x + dx * step, item.y + dy * step);
    const moved = next.find((entry) => entry.id === id);
    if (moved && (moved.x !== item.x || moved.y !== item.y)) return next;
  }
  return layout;
}

export function addWidget(layout: LayoutItem[], id: WidgetId): LayoutItem[] {
  if (layout.some((item) => item.id === id)) return layout;
  const { w, h } = WIDGETS[id];
  for (let y = 0; ; y++) {
    for (let x = 0; x <= COLUMNS - w; x++) {
      const item = { id, x, y, w, h };
      if (!hits(item, layout)) return compact([...layout, item]);
    }
  }
}

export function sanitizeLayout(input: unknown): LayoutItem[] | null {
  if (!Array.isArray(input)) return null;
  const seen = new Set<string>();
  return input.flatMap((raw: Partial<LayoutItem> | null) => {
    if (!raw || !raw.id || !WIDGET_IDS.includes(raw.id) || seen.has(raw.id)) return [];
    if (![raw.x, raw.y, raw.w, raw.h].every(Number.isInteger)) return [];
    seen.add(raw.id);
    return [fit(raw as LayoutItem)];
  });
}

export function defaultLayout(available: readonly WidgetId[]): LayoutItem[] {
  const tiles = TILES.filter((id) => available.includes(id));
  const h = ROWS / Math.ceil(tiles.length / 2);
  return [
    ...tiles.map((id, index) => {
      const alone = index === tiles.length - 1 && index % 2 === 0;
      return { id, x: (index % 2) * 3, y: Math.floor(index / 2) * h, w: alone ? 6 : 3, h };
    }),
    { id: 'events', x: 6, y: 0, w: 6, h: 3 },
    { id: 'processes', x: 6, y: 3, w: 6, h: 9 },
  ];
}

const fixed = (items: [WidgetId, number, number, number, number][]) => (available: readonly WidgetId[]) =>
  compact(items.filter(([id]) => available.includes(id)).map(([id, x, y, w, h]) => ({ id, x, y, w, h })));

export const PRESETS: { id: string; label: string; build: (available: readonly WidgetId[]) => LayoutItem[] }[] = [
  { id: 'default', label: 'CONTROL ROOM', build: defaultLayout },
  {
    id: 'processes',
    label: 'PROCESSES',
    build: fixed([['processes', 0, 0, 8, 12], ['cpu', 8, 0, 4, 3], ['memory', 8, 3, 4, 3], ['topMemory', 8, 6, 4, 3], ['events', 8, 9, 4, 3]]),
  },
  {
    id: 'hardware',
    label: 'HARDWARE',
    build: fixed([
      ['cpu', 0, 0, 4, 4], ['memory', 0, 4, 4, 4], ['disk', 0, 8, 4, 4],
      ['cores', 4, 0, 4, 4], ['volumes', 4, 4, 4, 4], ['gpu', 4, 8, 4, 4],
      ['system', 8, 0, 4, 4], ['sensors', 8, 4, 4, 4], ['battery', 8, 8, 4, 4],
    ]),
  },
  {
    id: 'io',
    label: 'DISK + NETWORK',
    build: fixed([['network', 0, 0, 6, 4], ['disk', 6, 0, 6, 4], ['interfaces', 0, 4, 6, 3], ['volumes', 6, 4, 6, 3], ['processes', 0, 7, 12, 5]]),
  },
];
