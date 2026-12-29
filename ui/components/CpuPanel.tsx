import { useMemo } from 'react';
import { limits } from '@/lib/alerts';
import { duration, level, temperature } from '@/lib/format';
import { Graph } from './Graph';
import type { PanelProps } from './PanelProps';
import { FocusPanel, Stats, TONE_TEXT } from './ui';
import { CoreBars } from './Widgets';

export function CpuPanel({ snapshot, history, capacity, spanSeconds, tempUnit, thresholds }: PanelProps) {
  const { cpu, host } = snapshot;
  const { warn, crit } = limits(thresholds.temp);
  const series = useMemo(() => [{ values: history.map((s) => s.cpu), color: '--phosphor' }], [history]);
  const chart = (
    <>
      <Stats
        items={[
          ['LOAD', cpu.load ? cpu.load.map((v) => v.toFixed(2)).join(' ') : '—'],
          ['FREQ', cpu.frequencyMhz ? `${(cpu.frequencyMhz / 1000).toFixed(2)} GHz` : '—'],
          ['TEMP', cpu.temperature ? temperature(cpu.temperature, tempUnit) : '—', cpu.temperature ? TONE_TEXT[level(cpu.temperature, warn, crit)] : ''],
          ['CORES', cpu.physicalCores ? `${cpu.physicalCores}C / ${cpu.cores.length}T` : `${cpu.cores.length}T`],
          ['UPTIME', duration(host.uptime)],
        ]}
      />
      <Graph series={series} max={100} capacity={capacity} spanSeconds={spanSeconds} />
    </>
  );
  return (
    <FocusPanel title="CPU" meta={cpu.brand || host.arch} chart={chart}>
      <CoreBars cores={cpu.cores} columns={`repeat(${cpu.cores.length > 16 ? 3 : 2}, minmax(0, 1fr))`} />
    </FocusPanel>
  );
}
