<div align="center">

<img src="assets/icon.svg" width="88" alt="">

# btop-gui

**내 컴퓨터의 관제실.**<br>
[btop](https://github.com/aristocratos/btop) 에서 영감을 받은 크로스플랫폼 GUI 시스템 모니터. macOS, Windows, Linux 를 지원합니다.

[![CI](https://github.com/mintsoft-opensource/btop-gui/actions/workflows/ci.yml/badge.svg)](https://github.com/mintsoft-opensource/btop-gui/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/mintsoft-opensource/btop-gui)](https://github.com/mintsoft-opensource/btop-gui/releases/latest)
[![License](https://img.shields.io/github/license/mintsoft-opensource/btop-gui)](LICENSE)

[**다운로드**](https://github.com/mintsoft-opensource/btop-gui/releases/latest) · [기능](#기능) · [배치](#배치) · [단축키](#단축키) · [개발](#개발) · [English](README.md)

<a href="assets/demo.mp4"><img src="assets/demo.gif" width="100%" alt="데모: 배치 편집, 프리셋 적용, 프로세스 탐색과 종료, 테마 전환"></a>

<sub>실제 화면을 예시 데이터로 녹화했습니다. 누르면 고화질 영상을 볼 수 있습니다.</sub>

</div>

## 기능

- **한 화면에 전부**: CPU, 메모리, GPU, 디스크, 네트워크, 배터리를 실시간 그래프로 보여 줍니다(디스크와 네트워크 그래프에는 눈금이 있습니다). NORMAL / WARNING / CRITICAL 배지가 상태와 그 이유를 알려 줍니다. 타일을 누르면 자세히 볼 수 있습니다.
- **내 마음대로 배치**: 패널을 끌어 옮기고, 모서리로 크기를 바꾸고, 15가지 패널을 넣고 뺄 수 있습니다.
- **알아보기 쉬운 프로세스**: 보조 프로세스를 앱별로 묶어, `Google Chrome Helper` 60줄이 한 줄이 됩니다. 목록·트리 보기, 검색, 정렬을 지원하고 줄마다 CPU 추이를 보여 줍니다. 보기 방식과 정렬 순서는 기억합니다.
- **안전한 프로세스 종료**: 정상 종료하거나 강제 종료합니다. 프로세스가 이미 끝나 그 PID 를 다른 프로세스가 쓰고 있으면 요청을 거부합니다.
- **이벤트 기록**: CPU·GPU 부하, 온도, 메모리, 스왑, 디스크 공간, 배터리가 기준을 넘은 때와 회복한 때를 기록합니다. 기준 근처에서 오르내려도 기록이 반복되지 않습니다. **Settings → Alerts** 에서 경고·위험 기준을 직접 정하거나 항목별로 끌 수 있습니다.
- **겉모습**: 라이트·다크 모드, 테마 3가지(Phosphor, Amber, Matrix), 스캔라인 효과(선택), °C / °F, 새로고침 간격과 그래프 길이 조절.
- **내 컴퓨터 안에서만**: 측정값은 이 컴퓨터에서 읽고 밖으로 나가지 않습니다.

<table>
  <tr>
    <td width="50%"><img src="assets/screenshot-hardware.png" alt="다크 모드의 Hardware 프리셋"></td>
    <td width="50%"><img src="assets/screenshot-light.png" alt="라이트 모드의 기본 배치"></td>
  </tr>
  <tr>
    <td align="center"><sub>Hardware 프리셋</sub></td>
    <td align="center"><sub>라이트 모드</sub></td>
  </tr>
</table>

## 설치

[Releases](https://github.com/mintsoft-opensource/btop-gui/releases/latest) 에서 내 시스템에 맞는 설치 파일을 받습니다.

| OS | 파일 |
|---|---|
| macOS (Apple Silicon) | `_aarch64.dmg` |
| macOS (Intel) | `_x64.dmg` |
| Windows | `_x64-setup.exe` 또는 `.msi` |
| Linux | `.deb`, `.rpm` 또는 `.AppImage` |

코드 서명을 하지 않은 앱이라 처음 실행할 때 시스템이 경고합니다.

- **macOS**: `xattr -cr /Applications/btop-gui.app` 을 실행한 뒤 앱을 엽니다
- **Windows**: SmartScreen 창에서 **추가 정보 → 실행** 을 누릅니다

## 배치

`e` 키나 ▦ 버튼을 누르면 배치를 편집할 수 있습니다. 바꾼 내용은 자동으로 저장됩니다.

| 하려는 일 | 방법 |
|---|---|
| 패널 옮기기 | 끌어서 옮깁니다. 크기가 같은 패널 위에 놓으면 서로 자리를 바꿉니다 |
| 패널 크기 바꾸기 | 오른쪽 아래 모서리를 끕니다 |
| 넣고 빼기 | 도구 모음의 **+** 버튼, 패널의 **✕** |
| 키보드로 하기 | `Tab` 으로 패널 선택, 화살표로 이동, `Shift` + 화살표로 크기 조절, `Delete` 로 제거 |
| 되돌리기 | 도구 모음의 **UNDO** 또는 `Ctrl`/`⌘` + `Z`. 편집 모드를 나가기 전까지 가능합니다 |
| 처음부터 다시 | 도구 모음의 **RESET** 또는 설정의 **RESET TO DEFAULT** |

**패널**: CPU, Memory, GPU, Disk, Network, Battery, Events, Processes, CPU cores, Volumes, Interfaces, Sensors, Top CPU, Top memory, System

**프리셋**: Control room(기본), Processes, Hardware, Disk + network

배치 편집은 창 너비가 900 px 이상일 때 됩니다. 더 좁으면 패널을 한 줄로 쌓아 보여 줍니다.

## 단축키

| 키 | 동작 |
|---|---|
| `1`–`6` | 항목 자세히 보기 |
| `e` | 배치 편집 |
| `a` `l` `t` | 앱별 / 목록 / 트리 보기 |
| `/` | 프로세스 검색 |
| `↑` `↓` `PgUp` `PgDn` | 프로세스 선택 |
| `→` `←` `Enter` | 앱 묶음 펼치기 / 접기 |
| `c` `m` `p` | CPU / 메모리 / PID 순 정렬 (한 번 더 누르면 역순) |
| `k` | 선택한 프로세스 종료 (앱 묶음에서는 가장 바쁜 프로세스로 이동) |
| `,` | 설정 |
| `Esc` | 닫기 / 선택 해제, 그다음 검색어 지우기 |

단축키는 실제 키 위치를 기준으로 동작하므로 한글 입력 상태에서도 쓸 수 있습니다.

## 플랫폼별 지원

| | macOS | Windows | Linux |
|---|:---:|:---:|:---:|
| CPU, 메모리, 디스크, 네트워크, 프로세스 | ✓ | ✓ | ✓ |
| GPU | ✓ (IOKit) | NVIDIA | AMD (sysfs), NVIDIA |
| 배터리 | ✓ | – | ✓ |

Windows 에서 **TERMINATE** 는 앱에 창을 닫으라고 요청합니다. 창이 없는 프로그램은 **FORCE KILL** 을 써야 합니다. NVIDIA 측정값에는 `nvidia-smi` 가 필요합니다. 온도 센서는 하드웨어와 OS 가 알려 주는 것만 보입니다. 내 계정에 권한이 있는 프로세스만 종료할 수 있고, PID 0, PID 1 과 이 앱 자신은 항상 거부합니다.

## 개발

Rust stable (1.90 이상), Node.js 22, [Tauri 사전 요구 사항](https://v2.tauri.app/start/prerequisites/)이 필요합니다.

```bash
npm ci && npm --prefix ui ci
npm run dev                                       # 데스크톱 앱 (핫 리로드)
npm run build                                     # 현재 OS 용 설치 파일
npm --prefix ui run build                         # Rust 검사 전에 한 번 필요
cargo test --workspace && npm --prefix ui test
```

```
crates/core    Rust 수집기 (sysinfo, GPU·배터리 읽기)
src-tauri      Tauri 2 데스크톱 셸, 스냅숏을 이벤트로 UI 에 전달
ui             Next.js 정적 내보내기 + Tailwind CSS v4
```

버그 제보는 [Issues](https://github.com/mintsoft-opensource/btop-gui/issues) 에 남겨 주세요. Pull request 도 환영합니다.

## 라이선스

[Apache-2.0](LICENSE) · Maintained by MintSoft · 독립 프로젝트이며 btop 과 관계가 없습니다.
