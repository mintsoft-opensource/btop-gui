'use client';

import { useEffect, useState } from 'react';
import { APPEARANCES, HISTORY_LENGTHS, INTERVALS, THEMES, type Settings } from '@/lib/settings';
import { AlertsDialog } from './AlertsDialog';
import { Dialog, button } from './ui';

interface Props {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  onClose: () => void;
}

function Choice<T extends string | number | boolean>({ value, options, label, onPick }: { value: T; options: readonly T[]; label: (option: T) => string; onPick: (option: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((option) => (
        <button key={String(option)} type="button" aria-pressed={option === value} className={button(option === value ? 'on' : 'plain')} onClick={() => onPick(option)}>
          {label(option)}
        </button>
      ))}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <span className="pt-1.5 text-[10px] tracking-[0.25em] text-muted">{label}</span>
      {children}
    </>
  );
}

export function SettingsDialog({ settings, onChange, onClose }: Props) {
  const [editingAlerts, setEditingAlerts] = useState(false);
  useEffect(() => {
    if (editingAlerts) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, editingAlerts]);

  return (
    <>
      <div inert={editingAlerts}>
        <Dialog title="SETTINGS" wide onClose={onClose}>
          <div className="grid grid-cols-[auto_1fr] items-start gap-x-[18px] gap-y-3">
            <Row label="APPEARANCE">
              <Choice value={settings.appearance} options={APPEARANCES} label={(mode) => mode.toUpperCase()} onPick={(appearance) => onChange({ appearance })} />
            </Row>
            <Row label="THEME">
              <Choice value={settings.theme} options={THEMES} label={(theme) => theme.toUpperCase()} onPick={(theme) => onChange({ theme })} />
            </Row>
            <Row label="SCANLINES">
              <Choice value={settings.scanlines} options={[true, false]} label={(on) => (on ? 'ON' : 'OFF')} onPick={(scanlines) => onChange({ scanlines })} />
            </Row>
            <Row label="TEMPERATURE">
              <Choice value={settings.tempUnit} options={['C', 'F'] as const} label={(unit) => `°${unit}`} onPick={(tempUnit) => onChange({ tempUnit })} />
            </Row>
            <Row label="GRAPH LENGTH">
              <Choice value={settings.historyLength} options={HISTORY_LENGTHS} label={(n) => `${n} pts`} onPick={(historyLength) => onChange({ historyLength })} />
            </Row>
            <Row label="REFRESH">
              <Choice value={settings.intervalMs} options={INTERVALS} label={(ms) => (ms < 1000 ? `${ms}ms` : `${ms / 1000}s`)} onPick={(intervalMs) => onChange({ intervalMs })} />
            </Row>
            <Row label="ALERTS">
              <div>
                <button type="button" className={button()} onClick={() => setEditingAlerts(true)}>EDIT THRESHOLDS</button>
              </div>
            </Row>
            <Row label="LAYOUT">
              <div>
                <button type="button" className={button()} disabled={settings.layout === null} onClick={() => onChange({ layout: null })}>RESET TO DEFAULT</button>
              </div>
            </Row>
          </div>
          <div className="mt-1.5 flex justify-end gap-2">
            <button className={button('on')} onClick={onClose}>DONE</button>
          </div>
        </Dialog>
      </div>
      {editingAlerts && (
        <AlertsDialog thresholds={settings.thresholds} tempUnit={settings.tempUnit} onSave={(thresholds) => onChange({ thresholds })} onClose={() => setEditingAlerts(false)} />
      )}
    </>
  );
}
