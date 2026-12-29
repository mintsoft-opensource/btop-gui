import { describe, expect, it } from 'vitest';
import { bits, bytes, clockTime, duration, hostLabel, niceCeil, ratio, span, temperature } from './format';
import { isPhysicalInterface, isStalled, pushSample, sampleSpanSeconds, sumTrends, trackProcesses, type Sample } from './history';
import { shortcutKey } from './keys';
import { COLUMNS, PRESETS, WIDGET_IDS, addWidget, compact, defaultLayout, moveItem, nudge, resizeItem, rowHeight, sanitizeLayout, type LayoutItem, type WidgetId } from './layout';
import { appName, arrange } from './processes';
import { DEFAULT_SETTINGS, sanitize } from './settings';
import { DEFAULT_THRESHOLDS, detectAlerts, diffAlerts, formatThreshold, metricOf, overall, parseThreshold, sanitizeThresholds, thresholdError } from './alerts';
import type { ProcessInfo, Snapshot } from './types';

const proc = (pid: number, parent: number | null, name: string, cpu = 0, memory = 0, command = `/usr/bin/${name}`): ProcessInfo => ({
  pid, parent, name, command, user: 'mint', cpu, memory, status: 'Run', startedAt: 0, readRate: 0, writeRate: 0,
});

describe('format', () => {
  it('formats byte sizes and bit rates', () => {
    expect(bytes(0)).toBe('0 B');
    expect(bytes(1536)).toBe('1.5 KB');
    expect(bytes(5 * 1024 ** 3)).toBe('5.0 GB');
    expect(bits(125_000)).toBe('1.0 Mb/s');
    expect(bits(250_000_000)).toBe('2.00 Gb/s');
  });

  it('clamps ratios and renders durations', () => {
    expect(ratio(5, 0)).toBe(0);
    expect(ratio(150, 100)).toBe(100);
    expect(duration(90061)).toBe('1d 1h');
    expect(duration(3725)).toBe('1h 2m');
  });

  it('dates past start times in local time', () => {
    expect(clockTime(new Date(2020, 0, 5, 1, 30).getTime() / 1000)).toBe('2020-01-05 01:30');
    expect(clockTime(new Date(2020, 0, 5, 23, 30).getTime() / 1000)).toBe('2020-01-05 23:30');
  });

  it('rounds chart scales up to 1, 2 or 5 steps in the given base', () => {
    expect(niceCeil(0, 1024)).toBe(1);
    expect(niceCeil(1, 1024)).toBe(1);
    expect(niceCeil(3 * 1024, 1024)).toBe(5 * 1024);
    expect(niceCeil(100 * 1024, 1024)).toBe(100 * 1024);
    expect(niceCeil(600 * 1024, 1024)).toBe(1024 ** 2);
    expect(niceCeil(1.2e6, 1000)).toBe(2e6);
  });

  it('converts temperatures, spans and host names', () => {
    expect(temperature(66.4, 'C')).toBe('66°C');
    expect(temperature(100, 'F')).toBe('212°F');
    expect(span(45)).toBe('45s');
    expect(span(120)).toBe('2m');
    expect(span(5400)).toBe('1.5h');
    expect(hostLabel('my-MacBook-Pro.local')).toBe('my-MacBook-Pro');
    expect(hostLabel('db01.example.com')).toBe('db01.example.com');
  });
});

const sample = (at: number): Sample => ({ at, cpu: 0, memory: 0, gpu: 0, battery: null, rx: 0, tx: 0, read: 0, write: 0 });

describe('history', () => {
  it('keeps the newest samples only', () => {
    let history: Sample[] = [];
    for (let i = 0; i < 5; i++) history = pushSample(history, sample(i), 3);
    expect(history.map((s) => s.at)).toEqual([2, 3, 4]);
  });

  it('derives the visible time span from sample spacing', () => {
    expect(sampleSpanSeconds([sample(0)], 120)).toBeNull();
    expect(sampleSpanSeconds([sample(0), sample(500), sample(1000)], 121)).toBe(60);
  });

  it('ignores virtual interfaces when totaling traffic', () => {
    expect(isPhysicalInterface('en0')).toBe(true);
    expect(isPhysicalInterface('wlp4s0')).toBe(true);
    expect(isPhysicalInterface('Ethernet')).toBe(true);
    expect(isPhysicalInterface('lo0')).toBe(false);
    expect(isPhysicalInterface('veth12ab')).toBe(false);
    expect(isPhysicalInterface('utun3')).toBe(false);
    for (const name of ['tun0', 'tap1', 'wg0', 'tailscale0', 'ztabc123', 'cni0', 'flannel.1', 'vmnet8', 'vboxnet0']) expect(isPhysicalInterface(name), name).toBe(false);
  });

  it('reports a stalled collector after several missed samples', () => {
    expect(isStalled(0, 4_000, 1000)).toBe(false);
    expect(isStalled(0, 6_000, 1000)).toBe(true);
    expect(isStalled(0, 12_000, 5000)).toBe(false);
    expect(isStalled(0, 16_000, 5000)).toBe(true);
  });
});

describe('arrange', () => {
  const list = [proc(1, null, 'launchd', 1), proc(20, 1, 'zsh', 2), proc(30, 20, 'node', 50), proc(40, 1, 'nginx', 10)];
  const pids = (rows: ReturnType<typeof arrange>) => rows.map((r) => (r.kind === 'process' ? r.process.pid : r.key));

  it('sorts flat lists and filters by name, user or pid', () => {
    expect(pids(arrange(list, { sort: 'cpu' }))).toEqual([30, 40, 20, 1]);
    expect(pids(arrange(list, { sort: 'cpu', filter: 'nod' }))).toEqual([30]);
    expect(pids(arrange(list, { sort: 'cpu', filter: '40' }))).toEqual([40]);
  });

  it('reverses the sort order on request', () => {
    expect(pids(arrange(list, { sort: 'cpu', reverse: true }))).toEqual([1, 20, 40, 30]);
    expect(pids(arrange(list, { sort: 'pid', mode: 'tree', reverse: true }))).toEqual([1, 40, 20, 30]);
  });

  it('nests children under parents in tree mode', () => {
    const rows = arrange(list, { sort: 'cpu', mode: 'tree' });
    expect(rows.map((r) => (r.kind === 'process' ? `${r.depth}:${r.process.name}` : r.key))).toEqual(['0:launchd', '1:zsh', '2:node', '1:nginx']);
  });

  it('ranks tree branches by their subtree totals', () => {
    const shells = [proc(1, null, 'login', 0), proc(2, 1, 'zsh', 0), proc(3, 2, 'node', 80), proc(9, null, 'idle', 5)];
    const rows = arrange(shells, { sort: 'cpu', mode: 'tree' });
    expect(pids(rows)).toEqual([1, 2, 3, 9]);
  });

  it('keeps processes caught in parent cycles', () => {
    const cyclic = [proc(5, 6, 'a'), proc(6, 5, 'b')];
    expect(pids(arrange(cyclic, { sort: 'pid', mode: 'tree' }))).toEqual([5, 6]);
  });
});

describe('app grouping', () => {
  const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const helper = '/Applications/Google Chrome.app/Contents/Frameworks/Google Chrome Framework.framework/Helpers/Google Chrome Helper.app/Contents/MacOS/Google Chrome Helper --type=gpu';
  const list = [
    proc(10, 1, 'Google Chrome', 5, 100, chrome),
    proc(11, 10, 'Google Chrome Helper', 30, 300, helper),
    proc(12, 10, 'Google Chrome Helper (Renderer)', 10, 200, helper),
    proc(20, 1, 'node', 20, 50),
  ];

  it('names apps by their outermost bundle', () => {
    expect(appName(list[1])).toBe('Google Chrome');
    expect(appName(list[3])).toBe('node');
  });

  it('collapses multi-process apps into one totaled row', () => {
    const rows = arrange(list, { sort: 'cpu', mode: 'apps' });
    expect(rows.map((r) => r.key)).toEqual(['gGoogle Chrome', 'p20']);
    const group = rows[0].kind === 'group' ? rows[0].group : null;
    expect(group?.total.cpu).toBe(45);
    expect(group?.total.memory).toBe(600);
    expect(group?.members).toHaveLength(3);
  });

  it('lists members under expanded groups', () => {
    const rows = arrange(list, { sort: 'cpu', mode: 'apps', expanded: new Set(['gGoogle Chrome']) });
    expect(rows.map((r) => r.key)).toEqual(['gGoogle Chrome', 'p11', 'p12', 'p10', 'p20']);
  });
});

describe('process trends', () => {
  it('keeps a bounded history per live pid', () => {
    let history = trackProcesses(new Map(), [proc(1, null, 'a', 10, 1), proc(2, null, 'b', 5, 2)], 2);
    history = trackProcesses(history, [proc(1, null, 'a', 20, 1)], 2);
    history = trackProcesses(history, [proc(1, null, 'a', 30, 1)], 2);
    expect(history.get(1)?.cpu).toEqual([20, 30]);
    expect(history.has(2)).toBe(false);
  });

  it('sums trends aligned to the newest sample', () => {
    expect(sumTrends([{ cpu: [1, 2, 3], memory: [] }, { cpu: [10], memory: [] }], 'cpu')).toEqual([1, 2, 13]);
  });
});

describe('settings', () => {
  it('falls back to defaults for unknown or malformed values', () => {
    expect(sanitize(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitize({ theme: 'neon', intervalMs: 3, scanlines: 'yes' })).toEqual(DEFAULT_SETTINGS);
    expect(sanitize({ theme: 'amber', appearance: 'light', intervalMs: 500, tempUnit: 'F', historyLength: 300, scanlines: false })).toEqual({
      theme: 'amber', appearance: 'light', intervalMs: 500, tempUnit: 'F', historyLength: 300, scanlines: false, layout: null,
      thresholds: DEFAULT_THRESHOLDS, processView: { mode: 'apps', sort: 'cpu', reverse: false },
    });
    expect(sanitize({ appearance: 'sepia' }).appearance).toBe('system');
  });

  it('remembers the process view and drops unknown values', () => {
    const view = { mode: 'tree', sort: 'io', reverse: true };
    expect(sanitize({ processView: view }).processView).toEqual(view);
    expect(sanitize({ processView: { mode: 'grid', sort: 'memory', reverse: 'yes' } }).processView).toEqual({ mode: 'apps', sort: 'memory', reverse: false });
    expect(sanitize({ processView: null }).processView).toEqual(DEFAULT_SETTINGS.processView);
  });

  it('keeps valid alert thresholds and resets each malformed one', () => {
    const saved = JSON.parse(JSON.stringify({ cpu: { warn: 50, crit: 60 }, gpu: { warn: null, crit: null }, memory: { warn: 95, crit: 90 }, disk: { warn: 0, crit: 101 }, temp: { warn: '80', crit: 90 }, battery: { warn: 40, crit: 5 } }));
    expect(sanitize({ thresholds: saved }).thresholds).toEqual({
      ...DEFAULT_THRESHOLDS, cpu: { warn: 50, crit: 60 }, gpu: { warn: null, crit: null }, battery: { warn: 40, crit: 5 },
    });
    expect(sanitizeThresholds('x')).toEqual(DEFAULT_THRESHOLDS);
    expect(sanitizeThresholds({ battery: { warn: 5, crit: 40 } }).battery).toEqual(DEFAULT_THRESHOLDS.battery);
  });
});

describe('shortcutKey', () => {
  it('uses the physical key so shortcuts work under non-latin input sources', () => {
    expect(shortcutKey({ key: 'ㅊ', code: 'KeyC' })).toBe('c');
    expect(shortcutKey({ key: '/', code: 'Slash' })).toBe('/');
    expect(shortcutKey({ key: '3', code: 'Digit3' })).toBe('3');
    expect(shortcutKey({ key: 'ArrowDown', code: 'ArrowDown' })).toBe('ArrowDown');
    expect(shortcutKey({ key: '2', code: 'Numpad2' })).toBe('2');
    expect(shortcutKey({ key: 'ArrowDown', code: 'Numpad2' })).toBe('ArrowDown');
  });
});

describe('alerts', () => {
  const snapshot = (overrides: Partial<Snapshot> = {}): Snapshot => ({
    at: 0,
    host: { name: 'mac', os: 'macOS', kernel: '', arch: 'arm64', uptime: 0, processCount: 0 },
    cpu: { brand: '', usage: 0, cores: [], frequencyMhz: 0, physicalCores: null, load: null, temperature: null },
    memory: { total: 100, used: 50, available: 50, free: 10, swapTotal: 0, swapUsed: 0 },
    disks: [{ name: 'd', mount: '/', fileSystem: 'apfs', total: 100, available: 50, readRate: 0, writeRate: 0, removable: false, readOnly: false }],
    networks: [],
    temperatures: [],
    processes: [],
    ...overrides,
  });
  const busy = (cpu: number, count = 5) => Array.from({ length: count }, (_, at) => ({ ...sample(at), cpu }));

  it('flags sustained CPU load, full memory, full volumes and low battery', () => {
    const alerts = detectAlerts(
      snapshot({
        memory: { total: 100, used: 95, available: 5, free: 1, swapTotal: 0, swapUsed: 0 },
        disks: [{ name: 'd', mount: '/', fileSystem: 'apfs', total: 100, available: 10, readRate: 0, writeRate: 0, removable: false, readOnly: false }],
        battery: { percent: 15, charging: false, plugged: false, remainingSecs: null },
      }),
      busy(95),
    );
    expect(alerts.map((a) => `${a.id}:${a.level}`)).toEqual(['cpu:crit', 'memory:crit', 'disk:/:warn', 'battery:warn']);
    expect(overall(alerts)).toBe('crit');
    expect(alerts.map(metricOf)).toEqual(['cpu', 'memory', 'disk', 'battery']);
  });

  it('uses custom thresholds and skips the ones turned off', () => {
    const full = snapshot({ memory: { total: 100, used: 88, available: 12, free: 1, swapTotal: 0, swapUsed: 0 }, battery: { percent: 35, charging: false, plugged: false, remainingSecs: null } });
    const levels = (patch: Partial<typeof DEFAULT_THRESHOLDS>) => detectAlerts(full, busy(60), { thresholds: { ...DEFAULT_THRESHOLDS, ...patch } }).map((a) => `${a.id}:${a.level}`);
    expect(levels({})).toEqual(['memory:warn']);
    expect(levels({ cpu: { warn: 50, crit: 60 }, memory: { warn: null, crit: null } })).toEqual(['cpu:crit']);
    expect(levels({ memory: { warn: null, crit: 88 } })).toEqual(['memory:crit']);
    expect(levels({ memory: { warn: 89, crit: null }, battery: { warn: 40, crit: 10 } })).toEqual(['battery:warn']);
  });

  it('holds a critical-only alert through small dips', () => {
    const thresholds = { ...DEFAULT_THRESHOLDS, cpu: { warn: null, crit: 90 } };
    expect(detectAlerts(snapshot(), busy(88), { thresholds })).toEqual([]);
    expect(detectAlerts(snapshot(), busy(88), { thresholds, active: new Set(['cpu']) }).map((a) => a.level)).toEqual(['crit']);
  });

  it('reads threshold fields in the shown unit', () => {
    expect(parseThreshold('cpu', ' 75 ', 'C')).toBe(75);
    expect(parseThreshold('cpu', '', 'C')).toBeNull();
    expect(parseThreshold('cpu', '7x', 'C')).toBeNaN();
    expect(parseThreshold('cpu', '75', 'F')).toBe(75);
    expect(parseThreshold('temp', '176', 'F')).toBeCloseTo(80);
    expect(formatThreshold('temp', parseThreshold('temp', '175', 'F'), 'F')).toBe('175');
    expect(formatThreshold('temp', 80, 'C')).toBe('80');
    expect(formatThreshold('gpu', null, 'C')).toBe('');
  });

  it('explains why a threshold is invalid', () => {
    expect(thresholdError('cpu', { warn: 75, crit: 90 })).toBeNull();
    expect(thresholdError('cpu', { warn: null, crit: null })).toBeNull();
    expect(thresholdError('cpu', { warn: 90, crit: 90 })).toMatch(/below/);
    expect(thresholdError('battery', { warn: 10, crit: 20 })).toMatch(/above/);
    expect(thresholdError('temp', { warn: 20, crit: 90 }, 'F')).toMatch(/104.*248/);
    expect(thresholdError('cpu', { warn: NaN, crit: 90 })).toMatch(/1.*100/);
  });

  it('ignores full volumes that cannot be written to', () => {
    const image = { name: 'Installer', mount: '/Volumes/Installer', fileSystem: 'hfs', total: 100, available: 0, readRate: 0, writeRate: 0, removable: true, readOnly: true };
    expect(detectAlerts(snapshot({ disks: [image] }), [])).toEqual([]);
    expect(detectAlerts(snapshot({ disks: [{ ...image, readOnly: false }] }), []).map((a) => a.level)).toEqual(['crit']);
  });

  it('ignores short CPU spikes and plugged-in batteries', () => {
    const alerts = detectAlerts(snapshot({ battery: { percent: 5, charging: true, plugged: true, remainingSecs: null } }), busy(99, 3));
    expect(alerts).toEqual([]);
    expect(overall(alerts)).toBe('ok');
  });

  it('warns about sustained GPU load', () => {
    const loaded = Array.from({ length: 5 }, (_, at) => ({ ...sample(at), gpu: 97 }));
    const alerts = detectAlerts(snapshot(), loaded);
    expect(alerts.map((a) => `${a.id}:${a.level}`)).toEqual(['gpu:warn']);
    expect(alerts.map(metricOf)).toEqual(['gpu']);
    expect(detectAlerts(snapshot(), loaded.slice(0, 3))).toEqual([]);
  });

  it('writes temperatures in the chosen unit', () => {
    const hot = snapshot({ cpu: { ...snapshot().cpu, temperature: 95 } });
    expect(detectAlerts(hot, []).map((a) => a.message)).toEqual(['CPU temperature 95°C']);
    expect(detectAlerts(hot, [], { tempUnit: 'F' }).map((a) => a.message)).toEqual(['CPU temperature 203°F']);
  });

  it('holds an active alert until the value is clearly below the threshold', () => {
    const at = (temperature: number) => snapshot({ cpu: { ...snapshot().cpu, temperature } });
    expect(detectAlerts(at(79), [])).toEqual([]);
    expect(detectAlerts(at(79), [], { active: new Set(['temp']) }).map((a) => a.level)).toEqual(['warn']);
    expect(detectAlerts(at(76), [], { active: new Set(['temp']) })).toEqual([]);
  });

  it('logs new, escalated and resolved alerts', () => {
    const warn = { id: 'cpu', label: 'CPU', level: 'warn' as const, message: 'CPU sustained at 80%' };
    const first = diffAlerts(new Map(), [warn], 1, 1);
    expect(first.events.map((e) => e.level)).toEqual(['warn']);
    expect(diffAlerts(first.active, [warn], 2, 1).events).toEqual([]);
    const escalated = diffAlerts(first.active, [{ ...warn, level: 'crit', message: 'CPU sustained at 95%' }], 3, 1);
    expect(escalated.events.map((e) => e.level)).toEqual(['crit']);
    expect(diffAlerts(escalated.active, [], 4, 1).events).toEqual([{ at: 4, id: 'cpu', level: 'ok', message: 'CPU back to normal' }]);
  });

  it('does not log flapping between levels or brief recoveries', () => {
    const warn = { id: 'cpu', label: 'CPU', level: 'warn' as const, message: 'CPU sustained at 88%' };
    const crit = { ...warn, level: 'crit' as const, message: 'CPU sustained at 92%' };
    let tracked = diffAlerts(new Map(), [crit], 0, 3).active;
    const logged: string[] = [];
    for (const [at, current] of [[1, [warn]], [2, [crit]], [3, []], [4, [warn]], [5, []], [6, []], [7, []]] as const) {
      const step = diffAlerts(tracked, [...current], at, 3);
      tracked = step.active;
      logged.push(...step.events.map((e) => `${e.at}:${e.level}`));
    }
    expect(logged).toEqual(['7:ok']);
  });
});

describe('layout', () => {
  const at = (id: WidgetId, x: number, y: number, w: number, h: number): LayoutItem => ({ id, x, y, w, h });
  const pos = (layout: LayoutItem[]) => Object.fromEntries(layout.map((i) => [i.id, [i.x, i.y, i.w, i.h]]));
  const overlapping = (layout: LayoutItem[]) =>
    layout.some((a, i) => layout.slice(i + 1).some((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h));
  const stack = [at('cpu', 0, 0, 6, 4), at('events', 0, 4, 6, 3), at('memory', 6, 0, 6, 4)];

  it('fills one screen by default, with or without GPU and battery', () => {
    const all = defaultLayout(WIDGET_IDS);
    expect(pos(all)).toMatchObject({ cpu: [0, 0, 3, 4], battery: [3, 8, 3, 4], events: [6, 0, 6, 3], processes: [6, 3, 6, 9] });
    for (const missing of [[], ['gpu'], ['gpu', 'battery']]) {
      const layout = defaultLayout(WIDGET_IDS.filter((id) => !missing.includes(id)));
      expect(overlapping(layout)).toBe(false);
      expect(layout.reduce((sum, i) => sum + i.w * i.h, 0)).toBe(COLUMNS * 12);
    }
  });

  it('keeps every preset free of overlaps', () => {
    for (const preset of PRESETS) expect(overlapping(preset.build(WIDGET_IDS)), preset.id).toBe(false);
  });

  it('closes vertical gaps and separates overlaps', () => {
    expect(pos(compact([at('cpu', 0, 5, 6, 4), at('events', 0, 6, 6, 3)]))).toEqual({ cpu: [0, 0, 6, 4], events: [0, 4, 6, 3] });
  });

  it('swaps widgets of the same size', () => {
    expect(pos(moveItem(stack, 'cpu', 5, 1))).toEqual({ cpu: [6, 0, 6, 4], memory: [0, 0, 6, 4], events: [0, 4, 6, 3] });
  });

  it('moves a widget past a different-sized neighbour', () => {
    expect(pos(moveItem(stack, 'cpu', 0, 1))).toEqual(pos(stack));
    expect(pos(moveItem(stack, 'cpu', 0, 2))).toMatchObject({ events: [0, 0, 6, 3], cpu: [0, 3, 6, 4] });
  });

  it('keeps moved widgets inside the grid', () => {
    expect(pos(moveItem([at('cpu', 0, 0, 6, 4)], 'cpu', 40, -3))).toEqual({ cpu: [6, 0, 6, 4] });
  });

  it('resizes within limits and pushes neighbours away', () => {
    const wide = resizeItem(stack, 'cpu', 8, 4);
    expect(pos(wide)).toMatchObject({ cpu: [0, 0, 8, 4], memory: [6, 4, 6, 4] });
    expect(overlapping(wide)).toBe(false);
    expect(pos(resizeItem(stack, 'cpu', 0, 0)).cpu).toEqual([0, 0, 2, 3]);
    expect(pos(resizeItem(stack, 'memory', 99, 4)).memory).toEqual([6, 0, 6, 4]);
  });

  it('nudges by keyboard until the widget actually moves', () => {
    expect(pos(nudge(stack, 'cpu', 0, 1))).toMatchObject({ events: [0, 0, 6, 3], cpu: [0, 3, 6, 4] });
    expect(nudge(stack, 'cpu', 0, -1)).toBe(stack);
  });

  it('adds widgets to the first free slot, once', () => {
    const added = addWidget([at('cpu', 0, 0, 6, 4)], 'cores');
    expect(pos(added).cores.slice(0, 2)).toEqual([6, 0]);
    expect(addWidget(added, 'cores')).toBe(added);
    expect(overlapping(addWidget(stack, 'processes'))).toBe(false);
  });

  it('accepts only valid stored layouts', () => {
    expect(sanitizeLayout(undefined)).toBeNull();
    expect(sanitizeLayout('x')).toBeNull();
    expect(sanitizeLayout([])).toEqual([]);
    expect(sanitizeLayout([at('cpu', 11, -2, 6, 1), at('cpu', 0, 0, 3, 3), { id: 'nope', x: 0, y: 0, w: 3, h: 3 }, { id: 'gpu', x: 'a' }, null])).toEqual([at('cpu', 6, 0, 6, 3)]);
  });
});

describe('rowHeight', () => {
  it('fits twelve rows on screen until rows would get too short', () => {
    expect(rowHeight(12 * 50 + 99)).toBe(50);
    expect(rowHeight(12 * 30 + 99)).toBe(30);
    expect(rowHeight(200)).toBe(26);
  });
});
