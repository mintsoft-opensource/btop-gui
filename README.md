<div align="center">

<img src="assets/icon.svg" width="88" alt="">

# btop-gui

**A control room for your computer.**<br>
Cross-platform GUI system monitor inspired by [btop](https://github.com/aristocratos/btop), for macOS, Windows and Linux.

[![CI](https://github.com/mintsoft-opensource/btop-gui/actions/workflows/ci.yml/badge.svg)](https://github.com/mintsoft-opensource/btop-gui/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/mintsoft-opensource/btop-gui)](https://github.com/mintsoft-opensource/btop-gui/releases/latest)
[![License](https://img.shields.io/github/license/mintsoft-opensource/btop-gui)](LICENSE)

[**Download**](https://github.com/mintsoft-opensource/btop-gui/releases/latest) · [Features](#features) · [Layouts](#layouts) · [Shortcuts](#keyboard-shortcuts) · [Development](#development) · [한국어](README.ko.md)

<a href="assets/demo.mp4"><img src="assets/demo.gif" width="100%" alt="Demo: editing the layout, applying a preset, browsing and ending processes, switching themes"></a>

<sub>Recorded from the real UI with sample data. Click for the full-quality video.</sub>

</div>

## Features

- **Everything on one screen**: CPU, memory, GPU, disk, network and battery, each with a live chart (disk and network charts show their scale) and a NORMAL / WARNING / CRITICAL badge that says why. Click a tile for details.
- **Your layout**: drag panels to move them, resize them from the corner, and add or remove any of 15 panels.
- **Processes that make sense**: helper processes are grouped under their app, so 60 `Google Chrome Helper` rows become one. Flat list and tree views, search, sorting and a CPU trend on every row. The view and sort order are remembered.
- **Safe process control**: terminate or force kill. If the process has already exited and its PID now belongs to another one, the request is refused.
- **Event log**: records when CPU or GPU load, temperature, memory, swap, disk space or battery crosses a threshold and when it recovers, without flapping. Set your own warning and critical levels, or turn any of them off, under **Settings → Alerts**.
- **Looks**: light and dark mode, three themes (Phosphor, Amber, Matrix), optional scanlines, °C / °F, adjustable refresh rate and graph length.
- **Local only**: metrics are read on your machine and stay there.

<table>
  <tr>
    <td width="50%"><img src="assets/screenshot-hardware.png" alt="Hardware preset in dark mode"></td>
    <td width="50%"><img src="assets/screenshot-light.png" alt="Default layout in light mode"></td>
  </tr>
  <tr>
    <td align="center"><sub>Hardware preset</sub></td>
    <td align="center"><sub>Light mode</sub></td>
  </tr>
</table>

## Install

Download the installer for your system from [Releases](https://github.com/mintsoft-opensource/btop-gui/releases/latest).

| OS | File |
|---|---|
| macOS (Apple Silicon) | `_aarch64.dmg` |
| macOS (Intel) | `_x64.dmg` |
| Windows | `_x64-setup.exe` or `.msi` |
| Linux | `.deb`, `.rpm` or `.AppImage` |

The builds are not code-signed, so the system warns you on first launch:

- **macOS**: run `xattr -cr /Applications/btop-gui.app`, then open the app
- **Windows**: in SmartScreen, choose **More info → Run anyway**

## Layouts

Press `e` or the ▦ button to edit the layout. Changes are saved automatically.

| To | Do this |
|---|---|
| Move a panel | Drag it. Dropping it on a panel of the same size swaps the two |
| Resize a panel | Drag its bottom-right corner |
| Add or remove | **+** buttons in the toolbar, **✕** on the panel |
| Use the keyboard | `Tab` to a panel, arrows to move, `Shift` + arrows to resize, `Delete` to remove |
| Undo | **UNDO** in the toolbar, or `Ctrl`/`⌘` + `Z`, until you leave edit mode |
| Start over | **RESET** in the toolbar, or **RESET TO DEFAULT** in settings |

**Panels**: CPU, Memory, GPU, Disk, Network, Battery, Events, Processes, CPU cores, Volumes, Interfaces, Sensors, Top CPU, Top memory, System

**Presets**: Control room (default), Processes, Hardware, Disk + network

Layout editing needs a window at least 900 px wide; narrower windows stack the panels in one column.

## Keyboard shortcuts

| Key | Action |
|---|---|
| `1`–`6` | Open metric details |
| `e` | Edit layout |
| `a` `l` `t` | Apps / list / tree view |
| `/` | Search processes |
| `↑` `↓` `PgUp` `PgDn` | Select a process |
| `→` `←` `Enter` | Expand / collapse an app group |
| `c` `m` `p` | Sort by CPU / memory / PID (again to reverse) |
| `k` | End the selected process (on an app group: go to its busiest process) |
| `,` | Settings |
| `Esc` | Close / clear selection, then clear the search |

Shortcuts follow physical key positions, so they work with any input source, such as Korean.

## Platform support

| | macOS | Windows | Linux |
|---|:---:|:---:|:---:|
| CPU, memory, disk, network, processes | ✓ | ✓ | ✓ |
| GPU | ✓ (IOKit) | NVIDIA | AMD (sysfs), NVIDIA |
| Battery | ✓ | – | ✓ |

On Windows, **TERMINATE** asks the app to close its windows; programs without a window need **FORCE KILL**. NVIDIA metrics need `nvidia-smi`. Temperature sensors depend on what the hardware and OS expose. You can only end processes your user is allowed to signal; PID 0, PID 1 and the app itself are always refused.

## Development

Requires Rust stable (1.90+), Node.js 22 and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

```bash
npm ci && npm --prefix ui ci
npm run dev                                       # desktop app with hot reload
npm run build                                     # installer for the current OS
npm --prefix ui run build                         # needed once before the Rust checks
cargo test --workspace && npm --prefix ui test
```

```
crates/core    Rust collector (sysinfo, plus GPU and battery readers)
src-tauri      Tauri 2 desktop shell, sends snapshots to the UI as events
ui             Next.js static export with Tailwind CSS v4
```

Bug reports and pull requests are welcome in [Issues](https://github.com/mintsoft-opensource/btop-gui/issues).

## License

[Apache-2.0](LICENSE) · Maintained by MintSoft · Independent project, not affiliated with btop.
