import { useMemo } from 'react';
import { rate } from '@/lib/format';
import { Graph } from './Graph';
import type { PanelProps } from './PanelProps';
import { FocusPanel, SideTitle } from './ui';
import { VolumeMeters } from './Widgets';

export function DiskPanel({ snapshot, history, capacity, spanSeconds }: PanelProps) {
  const series = useMemo(
    () => [
      { values: history.map((s) => s.read), color: '--phosphor' },
      { values: history.map((s) => s.write), color: '--amber', invert: true },
    ],
    [history],
  );
  const latest = history[history.length - 1];
  const meta = (
    <>
      <span className="text-phosphor">▲ READ {rate(latest?.read ?? 0)}</span> · <span className="text-amber">▼ WRITE {rate(latest?.write ?? 0)}</span>
    </>
  );
  return (
    <FocusPanel title="DISK I/O" meta={meta} chart={<Graph series={series} capacity={capacity} spanSeconds={spanSeconds} mirrored />}>
      <SideTitle>VOLUMES</SideTitle>
      <VolumeMeters disks={snapshot.disks} wide />
    </FocusPanel>
  );
}
