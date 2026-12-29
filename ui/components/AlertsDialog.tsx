'use client';

import { useEffect, useState } from 'react';
import { ALERT_KINDS, DEFAULT_THRESHOLDS, THRESHOLDS, formatThreshold, parseThreshold, thresholdError, type AlertKind, type Thresholds } from '@/lib/alerts';
import type { TempUnit } from '@/lib/format';
import { Dialog, button, cx, fieldInput } from './ui';

interface Props {
  thresholds: Thresholds;
  tempUnit: TempUnit;
  onSave: (thresholds: Thresholds) => void;
  onClose: () => void;
}

type Draft = Record<AlertKind, { warn: string; crit: string }>;
const HEAD = 'text-[9px] tracking-[0.2em]';
const FIELDS = [
  ['warn', 'warning'],
  ['crit', 'critical'],
] as const;

function toDraft(thresholds: Thresholds, unit: TempUnit): Draft {
  return Object.fromEntries(
    ALERT_KINDS.map((kind) => [kind, { warn: formatThreshold(kind, thresholds[kind].warn, unit), crit: formatThreshold(kind, thresholds[kind].crit, unit) }]),
  ) as Draft;
}

export function AlertsDialog({ thresholds, tempUnit, onSave, onClose }: Props) {
  const [draft, setDraft] = useState(() => toDraft(thresholds, tempUnit));
  const next = Object.fromEntries(
    ALERT_KINDS.map((kind) => [kind, { warn: parseThreshold(kind, draft[kind].warn, tempUnit), crit: parseThreshold(kind, draft[kind].crit, tempUnit) }]),
  ) as Thresholds;
  const errors = ALERT_KINDS.flatMap((kind) => {
    const error = thresholdError(kind, next[kind], tempUnit);
    return error ? [{ kind, error }] : [];
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <Dialog title="ALERT THRESHOLDS" onClose={onClose}>
      <form
        className="grid gap-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          if (errors.length > 0) return;
          onSave(next);
          onClose();
        }}
      >
        <div className="grid grid-cols-[1fr_9ch_9ch_3ch] items-center gap-x-3 gap-y-1.5">
          <span />
          <span className={cx(HEAD, 'text-amber')}>WARNING</span>
          <span className={cx(HEAD, 'text-red')}>CRITICAL</span>
          <span />
          {ALERT_KINDS.map((kind) => (
            <div key={kind} className="contents">
              <span>{THRESHOLDS[kind].label}</span>
              {FIELDS.map(([field, name]) => (
                <input
                  key={field}
                  className={cx(fieldInput, 'w-full py-1 text-right tabular-nums', errors.some((entry) => entry.kind === kind) && 'border-red')}
                  inputMode="decimal"
                  placeholder="off"
                  aria-label={`${THRESHOLDS[kind].label} ${name}`}
                  aria-invalid={errors.some((entry) => entry.kind === kind)}
                  value={draft[kind][field]}
                  onChange={(event) => setDraft({ ...draft, [kind]: { ...draft[kind], [field]: event.target.value } })}
                />
              ))}
              <span className="text-muted">{kind === 'temp' ? `°${tempUnit}` : '%'}</span>
            </div>
          ))}
        </div>
        <p role="status" className={cx('min-h-[2.8em] text-[11px]', errors.length > 0 ? 'text-red' : 'text-muted')}>
          {errors[0]?.error ?? 'Leave a field empty to turn that level off. Battery alerts fire when the charge drops to the value.'}
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" className={cx(button(), 'mr-auto')} onClick={() => setDraft(toDraft(DEFAULT_THRESHOLDS, tempUnit))}>DEFAULTS</button>
          <button type="button" className={button()} onClick={onClose}>CANCEL</button>
          <button type="submit" className={button('on')} disabled={errors.length > 0}>SAVE</button>
        </div>
      </form>
    </Dialog>
  );
}
