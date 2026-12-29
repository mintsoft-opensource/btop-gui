import { bits, bytes, niceCeil, percent, rate, ratio, temperature, type TempUnit } from '@/lib/format';
import type { Sample } from '@/lib/history';
import type { Snapshot } from '@/lib/types';
import type { Scale, Series } from './Graph';

export type Metric = 'cpu' | 'memory' | 'gpu' | 'disk' | 'network' | 'battery';

export interface Card {
  id: Metric;
  label: string;
  value: string;
  detail: string;
  series: Series[];
  max?: number;
  scale?: Scale;
  mirrored?: boolean;
}

export const DISK_SCALE: Scale = { floor: 100 * 1024, nice: (value) => niceCeil(value, 1024), label: rate };
export const NETWORK_SCALE: Scale = { floor: 12_500, nice: (value) => niceCeil(value * 8, 1000) / 8, label: bits };

export function metricCards(snapshot: Snapshot, history: Sample[], tempUnit: TempUnit): Card[] {
  const latest = history[history.length - 1];
  const { cpu, memory } = snapshot;
  const gpu = snapshot.gpus?.[0];
  const battery = snapshot.battery;
  const cards: Card[] = [
    {
      id: 'cpu',
      label: 'CPU',
      value: percent(cpu.usage),
      detail: [cpu.temperature ? temperature(cpu.temperature, tempUnit) : null, cpu.frequencyMhz ? `${(cpu.frequencyMhz / 1000).toFixed(1)} GHz` : null, `${cpu.cores.length} threads`].filter(Boolean).join(' · '),
      series: [{ values: history.map((s) => s.cpu), color: '--phosphor' }],
      max: 100,
    },
    {
      id: 'memory',
      label: 'MEMORY',
      value: percent(ratio(memory.used, memory.total)),
      detail: `${bytes(memory.used)} / ${bytes(memory.total)}`,
      series: [{ values: history.map((s) => s.memory), color: '--ice' }],
      max: 100,
    },
  ];
  if (gpu) {
    cards.push({
      id: 'gpu',
      label: 'GPU',
      value: percent(gpu.usage),
      detail: gpu.memoryUsed !== null ? `${bytes(gpu.memoryUsed)} in use` : gpu.name,
      series: [{ values: history.map((s) => s.gpu), color: '--amber' }],
      max: 100,
    });
  }
  cards.push(
    {
      id: 'disk',
      label: 'DISK',
      value: rate((latest?.read ?? 0) + (latest?.write ?? 0)),
      detail: `R ${rate(latest?.read ?? 0)} · W ${rate(latest?.write ?? 0)}`,
      series: [
        { values: history.map((s) => s.read), color: '--phosphor' },
        { values: history.map((s) => s.write), color: '--amber', invert: true },
      ],
      scale: DISK_SCALE,
      mirrored: true,
    },
    {
      id: 'network',
      label: 'NETWORK',
      value: bits((latest?.rx ?? 0) + (latest?.tx ?? 0)),
      detail: `▼ ${bits(latest?.rx ?? 0)} · ▲ ${bits(latest?.tx ?? 0)}`,
      series: [
        { values: history.map((s) => s.rx), color: '--phosphor' },
        { values: history.map((s) => s.tx), color: '--pink', invert: true },
      ],
      scale: NETWORK_SCALE,
      mirrored: true,
    },
  );
  if (battery) {
    cards.push({
      id: 'battery',
      label: 'BATTERY',
      value: percent(battery.percent),
      detail: battery.charging ? 'Charging' : battery.plugged ? 'On AC power' : 'On battery',
      series: [{ values: history.map((s) => s.battery ?? 0), color: '--ice' }],
      max: 100,
    });
  }
  return cards;
}
