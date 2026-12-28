'use client';

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { COLUMNS, PRESETS, ROWS, WIDGETS, addWidget, moveItem, nudge, readingOrder, resizeItem, type LayoutItem, type WidgetId } from '@/lib/layout';
import { button, caption, cx } from './ui';

const GAP = 9;
const MIN_ROW = 44;

interface Drag {
  id: WidgetId;
  kind: 'move' | 'resize';
  startX: number;
  startY: number;
  origin: LayoutItem;
}

interface GridProps {
  layout: LayoutItem[];
  editing: boolean;
  onChange: (layout: LayoutItem[]) => void;
  render: (id: WidgetId) => ReactNode;
}

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export function LayoutGrid({ layout, editing, onChange, render }: GridProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [draft, setDraft] = useState<LayoutItem[] | null>(null);
  useEffect(() => {
    if (editing) return;
    setDrag(null);
    setDraft(null);
  }, [editing]);
  const shown = (editing && draft) || layout;
  const ordered = editing ? [...shown].sort((a, b) => a.id.localeCompare(b.id)) : readingOrder(shown);

  const begin = (event: PointerEvent<HTMLElement>, item: LayoutItem, kind: Drag['kind']) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ id: item.id, kind, startX: event.clientX, startY: event.clientY + (scroller.current?.scrollTop ?? 0), origin: item });
  };

  const track = (event: PointerEvent<HTMLElement>) => {
    if (!drag || !grid.current || !scroller.current) return;
    const row = Math.max(MIN_ROW, (scroller.current.clientHeight - GAP * (ROWS - 1)) / ROWS);
    const dx = Math.round((event.clientX - drag.startX) / ((grid.current.clientWidth + GAP) / COLUMNS));
    const dy = Math.round((event.clientY + scroller.current.scrollTop - drag.startY) / (row + GAP));
    const { id, origin } = drag;
    if (dx === 0 && dy === 0) setDraft(null);
    else setDraft(drag.kind === 'move' ? moveItem(layout, id, origin.x + dx, origin.y + dy) : resizeItem(layout, id, origin.w + dx, origin.h + dy));
  };

  const finish = (commit: boolean) => {
    if (commit && draft) onChange(draft);
    setDrag(null);
    setDraft(null);
  };

  const remove = (id: WidgetId) => onChange(layout.filter((item) => item.id !== id));

  const onKeyDown = (event: KeyboardEvent<HTMLElement>, item: LayoutItem) => {
    if (event.target !== event.currentTarget) return;
    const arrow = ARROWS[event.key];
    if (arrow) onChange(event.shiftKey ? resizeItem(layout, item.id, item.w + arrow[0], item.h + arrow[1]) : nudge(layout, item.id, ...arrow));
    else if (event.key === 'Delete' || event.key === 'Backspace') {
      const index = ordered.indexOf(item);
      remove(item.id);
      requestAnimationFrame(() => {
        const rest = grid.current?.querySelectorAll<HTMLElement>('[role=group]');
        rest?.[Math.min(index, rest.length - 1)]?.focus();
      });
    }
    else return;
    event.preventDefault();
  };

  return (
    <div ref={scroller} className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto [scrollbar-width:thin] max-[900px]:overflow-visible">
      <div
        ref={grid}
        className="grid h-full auto-rows-[max(44px,calc((100%-99px)/12))] grid-cols-12 gap-[9px] max-[900px]:h-auto max-[900px]:auto-rows-auto max-[900px]:grid-cols-1"
      >
        {ordered.map((item) => (
          <div
            key={item.id}
            data-widget={item.id}
            className="relative grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] [grid-area:var(--area)] max-[900px]:h-(--stack) max-[900px]:[grid-area:auto]"
            style={{ '--area': `${item.y + 1} / ${item.x + 1} / span ${item.h} / span ${item.w}`, '--stack': item.id === 'processes' ? '70vh' : `${Math.max(180, item.h * 50)}px` } as CSSProperties}
          >
            <div className="contents" inert={editing}>{render(item.id)}</div>
            {editing && (
              <div
                role="group"
                tabIndex={0}
                aria-label={`${WIDGETS[item.id].label}: arrow keys move, Shift + arrows resize, Delete removes`}
                className={cx(
                  'absolute inset-0 z-3 cursor-grab touch-none rounded-lg border-2 border-dashed outline-none select-none focus-visible:border-solid focus-visible:border-phosphor active:cursor-grabbing max-[900px]:hidden',
                  drag?.id === item.id ? 'border-phosphor bg-phosphor/20' : 'border-line-strong bg-bg/45 hover:bg-phosphor/10',
                )}
                onPointerDown={(event) => begin(event, item, 'move')}
                onPointerMove={track}
                onPointerUp={() => finish(true)}
                onPointerCancel={() => finish(false)}
                onKeyDown={(event) => onKeyDown(event, item)}
              >
                <span className="absolute top-1/2 left-1/2 -translate-1/2 rounded-md border border-phosphor bg-surface px-3 py-1 font-display text-[11px] tracking-[0.2em] whitespace-nowrap text-phosphor">
                  {WIDGETS[item.id].label} <span className="text-muted">{item.w}×{item.h}</span>
                </span>
                <button
                  className={cx(button('crit'), 'absolute top-1.5 right-1.5 bg-surface px-2 py-0.5')}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => remove(item.id)}
                  aria-label={`Remove ${WIDGETS[item.id].label}`}
                  title="Remove"
                >
                  ✕
                </button>
                <span
                  data-resize
                  className="absolute right-0 bottom-0 size-6 cursor-nwse-resize touch-none rounded-br-md border-r-4 border-b-4 border-phosphor"
                  onPointerDown={(event) => begin(event, item, 'resize')}
                  title="Resize"
                />
              </div>
            )}
          </div>
        ))}
        {layout.length === 0 && <p className="col-span-full row-span-full place-self-center text-muted">Empty layout. Press e to add panels.</p>}
      </div>
    </div>
  );
}

interface ToolbarProps {
  layout: LayoutItem[];
  available: readonly WidgetId[];
  customized: boolean;
  onUndo: (() => void) | null;
  onChange: (layout: LayoutItem[] | null) => void;
  onDone: () => void;
}

export function LayoutToolbar({ layout, available, customized, onUndo, onChange, onDone }: ToolbarProps) {
  const missing = available.filter((id) => !layout.some((item) => item.id === id));
  const chip = 'px-2 py-[3px] text-[10px]';
  const add = (id: WidgetId) => {
    onChange(addWidget(layout, id));
    requestAnimationFrame(() => document.querySelector(`[data-widget="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 rounded-lg border border-phosphor bg-surface px-4 py-2.5 max-[900px]:hidden">
      <span className={caption}>ADD</span>
      <div className="flex flex-wrap gap-1.5">
        {missing.map((id) => (
          <button key={id} className={cx(button(), chip)} onClick={() => add(id)}>+ {WIDGETS[id].label}</button>
        ))}
        {missing.length === 0 && <span className="text-[11px] text-muted">Every panel is on screen</span>}
      </div>
      <div className="row-span-2 flex gap-2">
        <button className={button()} disabled={!onUndo} onClick={() => onUndo?.()} title="Undo the last change (Ctrl/⌘ Z)">UNDO</button>
        <button className={button('warn')} disabled={!customized} onClick={() => onChange(null)} title="Restore the default layout">RESET</button>
        <button className={button('on')} onClick={onDone}>DONE</button>
      </div>
      <span className={caption}>PRESETS</span>
      <div className="flex flex-wrap items-center gap-1.5">
        {PRESETS.map((preset) => (
          <button key={preset.id} className={cx(button(), chip)} onClick={() => onChange(preset.id === 'default' ? null : preset.build(available))}>{preset.label}</button>
        ))}
        <span className="ml-2 text-[11px] text-muted">Drag to move · drag a corner to resize</span>
      </div>
    </div>
  );
}
