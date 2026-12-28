use std::io::ErrorKind;
use std::path::Path;
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use crate::snapshot::{BatteryInfo, GpuInfo};

const GPU_EVERY: Duration = Duration::from_secs(1);
const BATTERY_EVERY: Duration = Duration::from_secs(10);
const RETRY_AFTER: Duration = Duration::from_secs(30);
const EXPIRES_AFTER: Duration = Duration::from_secs(15);

#[derive(Default)]
struct Readings {
    gpus: Vec<GpuInfo>,
    gpus_at: Option<Instant>,
    battery: Option<BatteryInfo>,
}

pub struct Hardware {
    readings: Arc<Mutex<Readings>>,
}

impl Default for Hardware {
    fn default() -> Self {
        let readings = Arc::new(Mutex::new(Readings::default()));
        let shared = Arc::downgrade(&readings);
        thread::spawn(move || {
            let mut nvidia = Nvidia::default();
            let mut battery_at: Option<Instant> = None;
            while shared.strong_count() > 0 {
                let battery = battery_at.is_none_or(|at| at.elapsed() >= BATTERY_EVERY).then(|| {
                    battery_at = Some(Instant::now());
                    platform_battery()
                });
                let gpus = platform_gpus().map(|mut gpus| {
                    gpus.extend(nvidia.gpus());
                    gpus
                });
                let Some(readings) = shared.upgrade() else { break };
                if let Ok(mut readings) = readings.lock() {
                    if let Some(battery) = battery {
                        readings.battery = battery;
                    }
                    if let Some(gpus) = gpus {
                        readings.gpus = gpus;
                        readings.gpus_at = Some(Instant::now());
                    }
                }
                drop(readings);
                thread::sleep(GPU_EVERY);
            }
        });
        Self { readings }
    }
}

impl Hardware {
    pub fn read(&self) -> (Vec<GpuInfo>, Option<BatteryInfo>) {
        let Ok(readings) = self.readings.lock() else {
            return Default::default();
        };
        let fresh = readings.gpus_at.is_some_and(|at| at.elapsed() < EXPIRES_AFTER);
        (if fresh { readings.gpus.clone() } else { Vec::new() }, readings.battery.clone())
    }
}

#[derive(Default)]
struct Nvidia {
    missing: bool,
    retry_at: Option<Instant>,
}

impl Nvidia {
    fn gpus(&mut self) -> Vec<GpuInfo> {
        if cfg!(target_os = "macos") || self.missing || self.retry_at.is_some_and(|at| Instant::now() < at) {
            return Vec::new();
        }
        match run(
            "nvidia-smi",
            &[
                "--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu",
                "--format=csv,noheader,nounits",
            ],
        ) {
            Ok(output) => parse_nvidia_smi(&output),
            Err(kind) => {
                self.missing = kind == ErrorKind::NotFound;
                self.retry_at = Some(Instant::now() + RETRY_AFTER);
                Vec::new()
            }
        }
    }
}

pub(crate) fn quiet_command(program: &str) -> Command {
    #[allow(unused_mut)]
    let mut command = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

fn run(program: &str, args: &[&str]) -> Result<String, ErrorKind> {
    let output = quiet_command(program).args(args).output().map_err(|error| error.kind())?;
    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).into_owned())
    } else {
        Err(ErrorKind::Other)
    }
}

#[cfg(target_os = "macos")]
fn platform_gpus() -> Option<Vec<GpuInfo>> {
    run("ioreg", &["-r", "-d", "1", "-w", "0", "-c", "IOAccelerator"])
        .ok()
        .map(|output| parse_ioreg(&output))
}

#[cfg(target_os = "linux")]
fn platform_gpus() -> Option<Vec<GpuInfo>> {
    use std::fs;
    let read = |path: std::path::PathBuf| fs::read_to_string(path).ok().map(|text| text.trim().to_string());
    let Ok(entries) = fs::read_dir("/sys/class/drm") else {
        return Some(Vec::new());
    };
    let mut cards: Vec<_> = entries
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| {
            path.file_name()
                .and_then(|name| name.to_str())
                .is_some_and(|name| name.starts_with("card") && name[4..].chars().all(|c| c.is_ascii_digit()))
        })
        .collect();
    cards.sort();
    let gpus = cards
        .into_iter()
        .filter_map(|card| {
            let device = card.join("device");
            let usage: f32 = read(device.join("gpu_busy_percent"))?.parse().ok()?;
            let temperature = fs::read_dir(device.join("hwmon"))
                .ok()
                .and_then(|mut dirs| dirs.next())
                .and_then(|dir| dir.ok())
                .and_then(|dir| read(dir.path().join("temp1_input")))
                .and_then(|milli| milli.parse::<f32>().ok())
                .map(|milli| milli / 1000.0);
            Some(GpuInfo {
                name: read(device.join("product_name"))
                    .unwrap_or_else(|| card.file_name().unwrap_or_default().to_string_lossy().to_string()),
                usage,
                memory_used: read(device.join("mem_info_vram_used")).and_then(|v| v.parse().ok()),
                memory_total: read(device.join("mem_info_vram_total")).and_then(|v| v.parse().ok()),
                temperature,
            })
        })
        .collect();
    Some(gpus)
}

#[cfg(not(any(target_os = "macos", target_os = "linux")))]
fn platform_gpus() -> Option<Vec<GpuInfo>> {
    Some(Vec::new())
}

#[cfg(target_os = "macos")]
fn platform_battery() -> Option<BatteryInfo> {
    parse_pmset(&run("pmset", &["-g", "batt"]).ok()?)
}

#[cfg(target_os = "linux")]
fn platform_battery() -> Option<BatteryInfo> {
    read_battery(Path::new("/sys/class/power_supply"))
}

#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
fn read_battery(root: &Path) -> Option<BatteryInfo> {
    let read = |path: &Path, file: &str| std::fs::read_to_string(path.join(file)).ok().map(|text| text.trim().to_string());
    let mut supplies: Vec<_> = std::fs::read_dir(root).ok()?.flatten().map(|entry| entry.path()).collect();
    supplies.sort();
    supplies.iter().find_map(|path| {
        if read(path, "type")? != "Battery" || read(path, "scope").is_some_and(|scope| scope == "Device") {
            return None;
        }
        let percent: f32 = read(path, "capacity")?.parse().ok()?;
        let status = read(path, "status").unwrap_or_default();
        Some(BatteryInfo {
            percent,
            charging: status == "Charging",
            plugged: status != "Discharging",
            remaining_secs: None,
        })
    })
}

#[cfg(not(any(target_os = "macos", target_os = "linux")))]
fn platform_battery() -> Option<BatteryInfo> {
    None
}

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub(crate) fn parse_ioreg(output: &str) -> Vec<GpuInfo> {
    output
        .split("+-o ")
        .filter_map(|block| {
            let statistics = &block[block.find("\"PerformanceStatistics\" = {")?..];
            let statistics = &statistics[..statistics.find('}').unwrap_or(statistics.len())];
            let usage: f32 = number_after(statistics, "\"Device Utilization %\"=")?;
            Some(GpuInfo {
                name: quoted_after(block, "\"model\" = \"").unwrap_or_else(|| "GPU".into()),
                usage,
                memory_used: number_after(statistics, "\"In use system memory\"="),
                memory_total: None,
                temperature: None,
            })
        })
        .collect()
}

pub(crate) fn parse_nvidia_smi(output: &str) -> Vec<GpuInfo> {
    const MIB: u64 = 1024 * 1024;
    output
        .lines()
        .filter_map(|line| {
            let fields: Vec<&str> = line.split(',').map(str::trim).collect();
            let [name, usage, used, total, temperature] = fields.as_slice() else {
                return None;
            };
            Some(GpuInfo {
                name: name.to_string(),
                usage: usage.parse().ok()?,
                memory_used: used.parse::<u64>().ok().map(|mib| mib * MIB),
                memory_total: total.parse::<u64>().ok().map(|mib| mib * MIB),
                temperature: temperature.parse().ok(),
            })
        })
        .collect()
}

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub(crate) fn parse_pmset(output: &str) -> Option<BatteryInfo> {
    let line = output.lines().find(|line| line.contains("InternalBattery"))?;
    let detail = line.split_once('\t')?.1;
    let mut parts = detail.split(';').map(str::trim);
    let percent: f32 = parts.next()?.trim_end_matches('%').parse().ok()?;
    let state = parts.next().unwrap_or_default();
    let remaining_secs = parts.next().and_then(|text| {
        let (hours, minutes) = text.split_whitespace().next()?.split_once(':')?;
        let seconds = hours.parse::<u64>().ok()? * 3600 + minutes.parse::<u64>().ok()? * 60;
        (seconds > 0 && !text.contains("no estimate")).then_some(seconds)
    });
    Some(BatteryInfo {
        percent,
        charging: state == "charging",
        plugged: output.contains("'AC Power'"),
        remaining_secs,
    })
}

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn number_after<T: std::str::FromStr>(text: &str, key: &str) -> Option<T> {
    let rest = &text[text.find(key)? + key.len()..];
    let end = rest.find(|c: char| !c.is_ascii_digit() && c != '.').unwrap_or(rest.len());
    rest[..end].parse().ok()
}

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn quoted_after(text: &str, key: &str) -> Option<String> {
    let rest = &text[text.find(key)? + key.len()..];
    Some(rest[..rest.find('"')?].to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_apple_gpu_statistics() {
        let output = r#"+-o AGXAcceleratorG14X  <class AGXAcceleratorG14X>
    {
      "PerformanceStatistics" = {"Tiler Utilization %"=45,"Device Utilization %"=37,"In use system memory"=2578382848}
      "model" = "Apple M2 Max"
    }"#;
        let gpus = parse_ioreg(output);
        assert_eq!(gpus.len(), 1);
        assert_eq!(gpus[0].name, "Apple M2 Max");
        assert_eq!(gpus[0].usage, 37.0);
        assert_eq!(gpus[0].memory_used, Some(2_578_382_848));
        assert!(parse_ioreg("+-o IOService <class IOService>").is_empty());
    }

    #[test]
    fn ignores_accumulated_gpu_statistics() {
        let output = r#"+-o AMDRadeonX4000  <class AMDRadeonX4000>
    {
      "PerformanceStatisticsAccum" = {"Device Utilization %"=0,"In use system memory"=1}
      "PerformanceStatistics" = {"Device Utilization %"=5,"In use system memory"=4096}
    }"#;
        let gpus = parse_ioreg(output);
        assert_eq!(gpus[0].usage, 5.0);
        assert_eq!(gpus[0].memory_used, Some(4096));
    }

    #[test]
    fn prefers_the_system_battery_over_peripherals() {
        let root = std::env::temp_dir().join(format!("btop-gui-power-{}", std::process::id()));
        let supply = |name: &str, files: &[(&str, &str)]| {
            std::fs::create_dir_all(root.join(name)).unwrap();
            for (file, text) in files {
                std::fs::write(root.join(name).join(file), text).unwrap();
            }
        };
        supply(
            "a_mouse",
            &[
                ("type", "Battery\n"),
                ("scope", "Device\n"),
                ("capacity", "15\n"),
                ("status", "Discharging\n"),
            ],
        );
        let peripheral_only = read_battery(&root);
        supply("BAT0", &[("type", "Battery\n"), ("capacity", "80\n"), ("status", "Charging\n")]);
        let laptop = read_battery(&root);
        std::fs::remove_dir_all(&root).unwrap();

        assert_eq!(peripheral_only, None);
        assert_eq!(laptop.map(|battery| (battery.percent, battery.charging)), Some((80.0, true)));
    }

    #[test]
    fn parses_nvidia_smi_rows() {
        let gpus = parse_nvidia_smi("NVIDIA GeForce RTX 4090, 12, 2048, 24564, 41\nbroken line\n");
        assert_eq!(gpus.len(), 1);
        assert_eq!(gpus[0].usage, 12.0);
        assert_eq!(gpus[0].memory_total, Some(24_564 * 1024 * 1024));
        assert_eq!(gpus[0].temperature, Some(41.0));
    }

    #[test]
    fn parses_pmset_battery_states() {
        let charged =
            parse_pmset("Now drawing from 'AC Power'\n -InternalBattery-0 (id=1)\t100%; charged; 0:00 remaining present: true").unwrap();
        assert_eq!(charged.percent, 100.0);
        assert!(charged.plugged && !charged.charging);
        assert_eq!(charged.remaining_secs, None);

        let draining =
            parse_pmset("Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1)\t64%; discharging; 3:25 remaining present: true")
                .unwrap();
        assert!(!draining.plugged && !draining.charging);
        assert_eq!(draining.remaining_secs, Some(3 * 3600 + 25 * 60));

        assert!(parse_pmset("Now drawing from 'AC Power'").is_none());
    }
}
