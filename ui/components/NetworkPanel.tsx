import { useMemo } from 'react';
import { bits } from '@/lib/format';
import { Graph } from './Graph';
import { NETWORK_SCALE } from './metrics';
import type { PanelProps } from './PanelProps';
import { FocusPanel } from './ui';
import { InterfaceTable } from './Widgets';

const MAX_INTERFACES = 6;

export function NetworkPanel({ snapshot, history, capacity, spanSeconds }: PanelProps) {
  const series = useMemo(
    () => [
      { values: history.map((s) => s.rx), color: '--phosphor' },
      { values: history.map((s) => s.tx), color: '--pink', invert: true },
    ],
    [history],
  );
  const latest = history[history.length - 1];
  const meta = (
    <>
      <span className="text-phosphor">▼ IN {bits(latest?.rx ?? 0)}</span> · <span className="text-pink">▲ OUT {bits(latest?.tx ?? 0)}</span>
    </>
  );
  return (
    <FocusPanel title="NETWORK" meta={meta} chart={<Graph series={series} scale={NETWORK_SCALE} capacity={capacity} spanSeconds={spanSeconds} mirrored />}>
      <InterfaceTable networks={snapshot.networks} limit={MAX_INTERFACES} />
    </FocusPanel>
  );
}
