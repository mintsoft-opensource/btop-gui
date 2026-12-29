import { ratio, temperature, type TempUnit } from './format';
import type { Sample } from './history';
import type { Snapshot } from './types';

export type AlertLevel = 'warn' | 'crit';

export interface Alert {
  id: string;
  label: string;
  level: AlertLevel;
  message: string;
}

export interface AlertEvent {
  at: number;
  id: string;
  level: AlertLevel | 'ok';
  message: string;
}

const SUSTAIN_SAMPLES = 5;
export const MAX_EVENTS = 100;
const RESOLVE_AFTER = 5;
const HOLD_MARGIN = 3;

export interface Threshold {
  warn: number | null;
  crit: number | null;
}

const PERCENT = { min: 1, max: 100 };
export const THRESHOLDS = {
  cpu: { label: 'CPU load', ...PERCENT, warn: 75, crit: 90 },
  gpu: { label: 'GPU load', ...PERCENT, warn: 90, crit: null },
  temp: { label: 'CPU temperature', min: 40, max: 120, warn: 80, crit: 90 },
  memory: { label: 'Memory used', ...PERCENT, warn: 85, crit: 92 },
  swap: { label: 'Swap used', ...PERCENT, warn: 80, crit: 95 },
  disk: { label: 'Volume used', ...PERCENT, warn: 85, crit: 95 },
  battery: { label: 'Battery left', ...PERCENT, warn: 20, crit: 10 },
} satisfies Record<string, Threshold & { label: string; min: number; max: number }>;

export type AlertKind = keyof typeof THRESHOLDS;
export type Thresholds = Record<AlertKind, Threshold>;
export const ALERT_KINDS = Object.keys(THRESHOLDS) as AlertKind[];

const everyKind = (pick: (kind: AlertKind) => Threshold) => Object.fromEntries(ALERT_KINDS.map((kind) => [kind, pick(kind)])) as Thresholds;
export const DEFAULT_THRESHOLDS: Thresholds = everyKind((kind) => ({ warn: THRESHOLDS[kind].warn, crit: THRESHOLDS[kind].crit }));

export function thresholdError(kind: AlertKind, { warn, crit }: Threshold, unit: TempUnit = 'C'): string | null {
  const { label, min, max } = THRESHOLDS[kind];
  if ([warn, crit].some((value) => value !== null && !(value >= min && value <= max))) {
    return `${label}: use a number from ${formatThreshold(kind, min, unit)} to ${formatThreshold(kind, max, unit)}, or leave it empty.`;
  }
  if (warn === null || crit === null) return null;
  if (kind === 'battery') return warn > crit ? null : `${label}: warning must be above critical.`;
  return warn < crit ? null : `${label}: warning must be below critical.`;
}

export function sanitizeThresholds(input: unknown): Thresholds {
  const raw = (input && typeof input === 'object' ? input : {}) as Partial<Record<AlertKind, Partial<Record<keyof Threshold, unknown>> | null>>;
  const valid = (value: unknown): value is number | null => value === null || typeof value === 'number';
  return everyKind((kind) => {
    const { warn, crit } = raw[kind] ?? {};
    return valid(warn) && valid(crit) && !thresholdError(kind, { warn, crit }) ? { warn, crit } : DEFAULT_THRESHOLDS[kind];
  });
}

export function parseThreshold(kind: AlertKind, text: string, unit: TempUnit): number | null {
  if (text.trim() === '') return null;
  const value = Number(text);
  return kind === 'temp' && unit === 'F' ? (value - 32) / 1.8 : value;
}

export function formatThreshold(kind: AlertKind, value: number | null, unit: TempUnit): string {
  if (value === null) return '';
  return String(+(kind === 'temp' && unit === 'F' ? value * 1.8 + 32 : value).toFixed(1));
}

export function limits({ warn, crit }: Threshold): { warn: number; crit: number } {
  return { warn: warn ?? Infinity, crit: crit ?? Infinity };
}

export interface AlertOptions {
  thresholds?: Thresholds;
  tempUnit?: TempUnit;
  active?: { has(id: string): boolean };
}

function grade(value: number, { warn, crit }: Threshold, margin: number): AlertLevel | null {
  if (crit !== null && value >= crit) return 'crit';
  const lowest = warn ?? crit;
  return lowest !== null && value >= lowest - margin ? (warn === null ? 'crit' : 'warn') : null;
}

export function detectAlerts(snapshot: Snapshot, history: Sample[], { thresholds = DEFAULT_THRESHOLDS, tempUnit = 'C', active }: AlertOptions = {}): Alert[] {
  const alerts: Alert[] = [];
  const gradeFor = (id: string, value: number, threshold: Threshold) => grade(value, threshold, active?.has(id) ? HOLD_MARGIN : 0);
  const push = (id: string, label: string, level: AlertLevel | null, message: string) => {
    if (level) alerts.push({ id, label, level, message });
  };

  const recent = history.slice(-SUSTAIN_SAMPLES);
  if (recent.length >= SUSTAIN_SAMPLES) {
    const cpu = recent.reduce((sum, sample) => sum + sample.cpu, 0) / recent.length;
    push('cpu', 'CPU', gradeFor('cpu', cpu, thresholds.cpu), `CPU sustained at ${cpu.toFixed(0)}%`);
    const gpu = recent.reduce((sum, sample) => sum + sample.gpu, 0) / recent.length;
    push('gpu', 'GPU', gradeFor('gpu', gpu, thresholds.gpu), `GPU sustained at ${gpu.toFixed(0)}%`);
  }

  const { memory } = snapshot;
  const used = ratio(memory.used, memory.total);
  push('memory', 'Memory', gradeFor('memory', used, thresholds.memory), `Memory at ${used.toFixed(0)}%`);
  if (memory.swapTotal > 0) {
    const swap = ratio(memory.swapUsed, memory.swapTotal);
    push('swap', 'Swap', gradeFor('swap', swap, thresholds.swap), `Swap at ${swap.toFixed(0)}%`);
  }

  if (snapshot.cpu.temperature) {
    push('temp', 'CPU temperature', gradeFor('temp', snapshot.cpu.temperature, thresholds.temp), `CPU temperature ${temperature(snapshot.cpu.temperature, tempUnit)}`);
  }

  for (const disk of snapshot.disks) {
    if (disk.readOnly) continue;
    const full = ratio(disk.total - disk.available, disk.total);
    push(`disk:${disk.mount}`, `Volume ${disk.mount}`, gradeFor(`disk:${disk.mount}`, full, thresholds.disk), `Volume ${disk.mount} ${full.toFixed(0)}% full`);
  }

  const battery = snapshot.battery;
  if (battery && !battery.plugged) {
    const { warn, crit } = thresholds.battery;
    const drained = { warn: warn && 100 - warn, crit: crit && 100 - crit };
    push('battery', 'Battery', gradeFor('battery', 100 - battery.percent, drained), `Battery at ${battery.percent.toFixed(0)}%`);
  }

  return alerts;
}

export interface TrackedAlert {
  alert: Alert;
  missing: number;
}

export function diffAlerts(
  previous: ReadonlyMap<string, TrackedAlert>,
  current: Alert[],
  at: number,
  settle = RESOLVE_AFTER,
): { active: Map<string, TrackedAlert>; events: AlertEvent[] } {
  const active = new Map<string, TrackedAlert>();
  const events: AlertEvent[] = [];
  for (const alert of current) {
    const seen = previous.get(alert.id)?.alert;
    if (!seen || (seen.level === 'warn' && alert.level === 'crit')) events.push({ at, id: alert.id, level: alert.level, message: alert.message });
    active.set(alert.id, { alert: { ...alert, level: seen?.level === 'crit' ? 'crit' : alert.level }, missing: 0 });
  }
  for (const [id, tracked] of previous) {
    if (active.has(id)) continue;
    if (tracked.missing + 1 >= settle) events.push({ at, id, level: 'ok', message: `${tracked.alert.label} back to normal` });
    else active.set(id, { ...tracked, missing: tracked.missing + 1 });
  }
  return { active, events };
}

export function overall(alerts: Iterable<Alert>): 'ok' | AlertLevel {
  let level: 'ok' | AlertLevel = 'ok';
  for (const alert of alerts) {
    if (alert.level === 'crit') return 'crit';
    level = 'warn';
  }
  return level;
}

const ALERT_METRIC: [RegExp, string][] = [
  [/^(cpu|temp)$/, 'cpu'],
  [/^(memory|swap)$/, 'memory'],
  [/^gpu$/, 'gpu'],
  [/^disk:/, 'disk'],
  [/^battery$/, 'battery'],
];

export function metricOf(alert: Alert): string | null {
  return ALERT_METRIC.find(([pattern]) => pattern.test(alert.id))?.[1] ?? null;
}
