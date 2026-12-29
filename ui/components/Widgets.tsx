import { useMemo, type ReactNode } from 'react';
import { limits, type Threshold } from '@/lib/alerts';
import { bits, bytes, duration, level, percent, ratio, temperature } from '@/lib/format';
import { isPhysicalInterface } from '@/lib/history';
import { groupApps } from '@/lib/processes';
import type { Snapshot } from '@/lib/types';
import { Meter } from './Meter';
import type { PanelProps } from './PanelProps';
import { Bar, Panel, TONE_TEXT, cx } from './ui';

const TOP_APPS = 12;
const HEAD = 'px-1 pb-1 text-left text-[9px] font-normal tracking-[0.25em] text-muted';
const CELL = 'px-1 py-[3px] whitespace-nowrap';

export function CoreBars({ cores, columns }: { cores: number[]; columns: string }) {
  return (
    <div className="grid content-start gap-x-3.5 gap-y-[5px]" style={{ gridTemplateColumns: columns }}>
      {cores.map((usage, index) => (
        <div key={index} className="grid grid-cols-[3.4ch_1fr_4.5ch] items-center gap-1.5 text-[11px] whitespace-pre text-muted tabular-nums">
          <span>C{index}</span>
          <Bar value={usage} tone={level(usage)} />
          <span className={cx('text-right text-fg', TONE_TEXT[level(usage)])}>{usage.toFixed(0).padStart(3, ' ')}%</span>
        </div>
      ))}
    </div>
  );
}

export function VolumeMeters({ disks, limit, wide }: { disks: Snapshot['disks']; limit: Threshold; wide?: boolean }) {
  return disks.map((disk) => (
    <Meter
      key={disk.mount}
      wide={wide}
      label={disk.mount}
      value={ratio(disk.total - disk.available, disk.total)}
      detail={disk.readOnly ? `read-only / ${bytes(disk.total)}` : `${bytes(disk.available)} free / ${bytes(disk.total)}`}
      {...limits(disk.readOnly ? { warn: null, crit: null } : limit)}
    />
  ));
}

export function InterfaceTable({ networks, limit }: { networks: Snapshot['networks']; limit?: number }) {
  const interfaces = networks.filter((net) => isPhysicalInterface(net.name) && net.rxTotal + net.txTotal > 0).slice(0, limit);
  return (
    <table className="w-full border-collapse text-[11px] tabular-nums">
      <thead>
        <tr>
          <th className={HEAD}>IFACE</th>
          <th className={HEAD}>IN</th>
          <th className={HEAD}>OUT</th>
          <th className={`${HEAD} text-right`}>TOTAL</th>
        </tr>
      </thead>
      <tbody>
        {interfaces.map((net) => (
          <tr key={net.name}>
            <td className={`${CELL} max-w-[10ch] truncate text-fg`} title={net.addresses.join('\n')}>{net.name}</td>
            <td className={`${CELL} text-phosphor`}>{bits(net.rxRate)}</td>
            <td className={`${CELL} text-pink`}>{bits(net.txRate)}</td>
            <td className={`${CELL} text-right text-muted`}>{bytes(net.rxTotal + net.txTotal)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ListPanel({ title, meta, children }: { title: string; meta?: ReactNode; children: ReactNode }) {
  return (
    <Panel title={title} meta={meta} className="flex min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">{children}</div>
    </Panel>
  );
}

export function CoresWidget({ snapshot }: PanelProps) {
  const { cores } = snapshot.cpu;
  return (
    <ListPanel title="CPU CORES" meta={`${cores.length} threads`}>
      <CoreBars cores={cores} columns="repeat(auto-fill, minmax(150px, 1fr))" />
    </ListPanel>
  );
}

export function VolumesWidget({ snapshot, thresholds }: PanelProps) {
  return (
    <ListPanel title="VOLUMES" meta={`${snapshot.disks.length} mounted`}>
      <VolumeMeters disks={snapshot.disks} limit={thresholds.disk} wide />
    </ListPanel>
  );
}

export function InterfacesWidget({ snapshot }: PanelProps) {
  return (
    <ListPanel title="INTERFACES">
      <InterfaceTable networks={snapshot.networks} />
    </ListPanel>
  );
}

export function SensorsWidget({ snapshot, tempUnit, thresholds }: PanelProps) {
  const sensors = [...snapshot.temperatures].sort((a, b) => b.celsius - a.celsius);
  return (
    <ListPanel title="SENSORS" meta={`${sensors.length} found`}>
      {sensors.length === 0 && <p className="text-muted">No temperature sensors reported.</p>}
      {sensors.map((sensor, index) => (
        <Meter key={`${sensor.label}-${index}`} wide label={sensor.label} value={sensor.celsius} detail={temperature(sensor.celsius, tempUnit)} {...limits(thresholds.temp)} />
      ))}
    </ListPanel>
  );
}

export function TopAppsWidget({ snapshot, by }: PanelProps & { by: 'cpu' | 'memory' }) {
  const top = useMemo(
    () => groupApps(snapshot.processes).sort((a, b) => b.total[by] - a.total[by]).slice(0, TOP_APPS),
    [snapshot.processes, by],
  );
  const threads = Math.max(1, snapshot.cpu.cores.length);
  return (
    <ListPanel title={by === 'cpu' ? 'TOP CPU' : 'TOP MEMORY'} meta="by app">
      {top.map((app) =>
        by === 'cpu' ? (
          <Meter key={app.name} wide label={app.name} value={app.total.cpu / threads} detail={percent(app.total.cpu, 1)} warn={30} crit={70} />
        ) : (
          <Meter key={app.name} wide label={app.name} value={ratio(app.total.memory, snapshot.memory.total)} detail={bytes(app.total.memory)} warn={Infinity} crit={Infinity} />
        ),
      )}
    </ListPanel>
  );
}

export function SystemWidget({ snapshot }: PanelProps) {
  const { host, cpu, memory } = snapshot;
  const facts: [string, string][] = [
    ['OS', host.os],
    ['KERNEL', host.kernel],
    ['ARCH', host.arch],
    ['CPU', cpu.brand || '—'],
    ['CORES', cpu.physicalCores ? `${cpu.physicalCores} cores / ${cpu.cores.length} threads` : `${cpu.cores.length} threads`],
    ['MEMORY', bytes(memory.total)],
    ['SWAP', memory.swapTotal > 0 ? `${bytes(memory.swapUsed)} / ${bytes(memory.swapTotal)}` : '—'],
    ['UPTIME', duration(host.uptime)],
  ];
  return (
    <ListPanel title="SYSTEM">
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-1.5 text-[12px]">
        {facts.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-[9px] tracking-[0.25em] text-muted">{label}</dt>
            <dd className="truncate" title={value}>{value}</dd>
          </div>
        ))}
      </dl>
    </ListPanel>
  );
}
