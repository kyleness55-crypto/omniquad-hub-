# Betaflight 4.5.5 + ESC reference for the Claude helper

Gathered 2026-11-28 from official sources (no drone touched):
- Betaflight firmware source, tag `4.5.5` (github.com/betaflight/betaflight): `cli/settings.c`, `cli/cli.c`, `flight/pid.c/h`, `sensors/gyro.c/h`, `pg/rpm_filter.c`, `pg/dyn_notch.c`, `pg/motor.c`, `fc/controlrate_profile.c`, `blackbox/blackbox.c`
- Betaflight docs (github.com/betaflight/betaflight.com): 4.5 Release Notes, DShot RPM Filtering, Freestyle Tuning Principles, PID Tuning Guide, Blackbox logging, Blackbox Internals
- betaflight/blackbox-tools (blackbox_decode) and betaflight/blackbox-log-viewer READMEs
- ESC Configurator source (github.com/stylesuxx/esc-configurator, `master`): `utils/FourWay*.js`, `utils/Msp.js`, `utils/Serial.js`, `sources/{Bluejay,BlheliS,Blheli,AM32}/{eeprom,settings}.js`

The full list of every CLI setting with its range is in `bf455_cli_settings.tsv` (680 settings, parsed straight from the firmware source). Source code wins over docs where they disagree (example: docs say `ez_landing_limit` default 5, the 4.5.5 source says 15).

---

## 1. Talking to the FC

**USB CLI (what worked before on Kyle's PC):** open the COM port at 115200 8N1, send `#` and a newline to enter CLI mode. The prompt is `# `. Lines end in `\r\n`.

| Command | Use |
|---|---|
| `version`, `status`, `tasks` | firmware, sensors, CPU load, loop rate, arming flags |
| `diff all` | everything changed from defaults (the backup to save before any change) |
| `dump all` | everything, including defaults |
| `get <text>` | show one setting plus its allowed range (partial match works, e.g. `get rpm_`) |
| `set name = value` | change in RAM only. Nothing is permanent until `save` |
| `profile <n>` / `rateprofile <n>` | select PID profile / rate profile (only touch profile 0 for Kyle) |
| `save` | write to flash and reboot. **Only with Kyle's OK** |
| `exit` | leave CLI and reboot *without saving* (throws away `set` changes) |
| `defaults` | factory reset. **Never run without explicit OK** |
| `sd_info` | SD card state |
| `msc` | reboot into USB mass storage, so the SD card appears as a drive in Windows. No need to pull the card. Unplug USB to return to normal |
| `dshot_telemetry_info` | per-motor eRPM and bidir DShot error rate (needs battery plugged in) |
| `motor <i> <value>` | spins a motor. **Never, props or not, without Kyle's OK** |
| `escprog`, `dshotprog`, `bl` | ESC passthrough / DShot ESC commands / FC bootloader. Off-limits unless Kyle asks |
| `batch start` / `batch end` | wrap a pasted block so errors are reported together |

**MSP** (what the Configurator and ESC Configurator use): v1 frame `$M<` + len + cmd + payload + XOR checksum; v2 frame `$X<` + flag + cmd(16-bit) + len(16-bit) + payload + CRC8 DVB-S2. Useful cmds: 1 API_VERSION, 2 FC_VARIANT, 3 FC_VERSION, 4 BOARD_INFO, 101 STATUS, 104 MOTOR, 130 BATTERY_STATE, 245 SET_PASSTHROUGH (ESC access). The CLI is simpler and good enough for everything except ESC passthrough.

**Gotchas**
- Cell count: if the FC boots on USB and the battery is plugged in after, it can read 1S and pick the wrong profile. Plug battery first (or replug battery with USB out) before reading which profile is active.
- Bidir DShot shows 100% errors on USB power alone. Plug in the battery before judging telemetry.
- SpeedyBee app over Bluetooth and USB at the same time conflict. Use one.

---

## 2. Key settings and 4.5.5 defaults

Kyle's current values (from memory, diff 2026-11-26) are in the last column where known.

### PID profile (per profile: `PROFILE_VALUE`)
| Setting | Default | Range | Kyle 6S |
|---|---|---|---|
| p/i/d/f_roll | 45 / 80 / 40 / 120 | P,I,D 0-250, F 0-1000 | defaults |
| p/i/d/f_pitch | 47 / 84 / 46 / 125 | same | defaults |
| p/i/d/f_yaw | 45 / 80 / 0 / 120 | same | defaults |
| d_min_roll / pitch / yaw | 30 / 34 / 0 | 0-250 | defaults |
| d_max_gain / d_max_advance | 37 / 20 | 0-100 / 0-200 | |
| simplified_pids_mode | RPY | OFF, RP, RPY | sliders on |
| simplified_* sliders | 100 (each) | PIDs 0-200, filters 10-200 | |
| dterm_lpf1_dyn_min/max_hz | 75 / 150 | 0-1000 | defaults |
| dterm_lpf1_type / lpf2_type | PT1 / PT1 | PT1, BIQUAD, PT2, PT3 | |
| dterm_lpf2_static_hz | 150 | 0-1000 | |
| dterm_lpf1_dyn_expo | 5 | 0-10 | |
| feedforward_averaging | OFF | OFF, 2_POINT, 3_POINT, 4_POINT | 2_POINT |
| feedforward_smooth_factor / jitter_factor / boost | 25 / 7 / 15 | 0-95 / 0-20 / 0-50 | 65 / 10 / – |
| feedforward_max_rate_limit | 90 | 0-200 | |
| anti_gravity_gain / cutoff / p_gain | 80 / 5 / 100 | 0-250 / 2-50 / 0-250 | |
| iterm_relax / type / cutoff | RP / SETPOINT / 15 | | |
| iterm_windup / iterm_limit | 85 / 400 | 30-100 / 0-500 | |
| tpa_mode / rate / breakpoint | D / 65 / 1350 | PD, D / 0-100 / 1000-2000 | |
| tpa_low_rate / breakpoint / always | 20 / 1050 / OFF | | |
| throttle_boost / cutoff | 5 / 15 | 0-100 / 5-50 | |
| vbat_sag_compensation | 0 | 0-150 | 100 |
| thrust_linear | 0 | 0-150 | |
| dyn_idle_min_rpm (x100) | 0 | 0-200 | 35 |
| dyn_idle_start_increase | 50 (=5%) | 10-255 | |
| motor_output_limit | 100 | percent (check with `get`) | **92, never change** |
| auto_profile_cell_count | 0 (stay) | cell count, -1 = change (check with `get`) | **6/4/5 per profile, never change** |
| angle_p_gain / angle_feedforward | 50 / 50 | 0-200 | |
| angle_limit | 60 | 10-85 | |
| angle_earth_ref | 100 | 0-100 | |
| angle_feedforward_smoothing_ms | 80 | 10-250 | |
| horizon_level_strength / limit_sticks / limit_degrees | 75 / 75 / 135 | | |
| yaw_lowpass_hz | 100 | 0-500 | |
| ez_landing_threshold / limit / speed | 25 / 15 / 50 | needs `mixer_type = EZLANDING` | |

### Gyro and global filters (`MASTER_VALUE`, shared by all profiles)
| Setting | Default | Range | Kyle |
|---|---|---|---|
| gyro_lpf1_type | PT1 | PT1, BIQUAD, PT2, PT3 | |
| gyro_lpf1_dyn_min/max_hz | 250 / 500 | 0-1000 | was 0 / 875 (fix sent to restore) |
| gyro_lpf1_static_hz | 250 | 0-1000 | was 0 |
| gyro_lpf2_static_hz | 500 | 0-1000 | |
| gyro_lpf1_dyn_expo | 5 | 0-10 | |
| simplified_gyro_filter / multiplier | ON / 100 | 10-200 | |
| dyn_notch_count / q | 3 / 300 | 0-5 / 1-1000 | default 3 |
| dyn_notch_min/max_hz | 100 / 600 | 20-250 / 200-1000 | |
| rpm_filter_harmonics | 3 | 0-3 | |
| rpm_filter_weights | 100,100,100 | 0-100 each | |
| rpm_filter_q | 500 | 250-3000 (docs: stay ≤750-1000) | 650 |
| rpm_filter_min_hz / fade_range_hz / lpf_hz | 100 / 50 / 150 | 30-200 / 0-1000 / 100-500 | |
| dshot_bidir | OFF | | ON |
| motor_pwm_protocol | board default (DSHOT600 generic) | | DSHOT300 |
| motor_poles | 14 | 4-255 | 14 (12N14P) |
| motor_kv | 1960 | | |
| dshot_idle_value | 550 (=5.5%) | 0-2000 | |
| pid_process_denom | target | 1-16 | 2 (4k) |
| motor_output_reordering | 0,1,2,3 | | **2,3,0,1, never change** |

### Rates (per rate profile, Kyle uses rateprofile 0, ACTUAL)
Defaults: `rates_type = ACTUAL`, rc_rate 7 (=70 center deg/s), srate 67 (=670 max deg/s), expo 0. In ACTUAL: `*_rc_rate` x10 = center sensitivity, `*_srate` x10 = max rate, `*_expo` /100 = expo. Kyle: roll/pitch 200 / 670 / 0.54, yaw 200 / 500 / 0.30. Since 4.5, Angle mode uses the normal rates for stick feel (no separate angle expo), so rate changes affect Angle mode too.

### Blackbox
| Setting | Default | Kyle |
|---|---|---|
| blackbox_device | board (NONE / SPIFLASH / SDCARD / SERIAL) | SDCARD |
| blackbox_sample_rate | 1/4 (choices 1/1, 1/2, 1/4, 1/8, 1/16) | 1/2 |
| blackbox_mode | NORMAL (NORMAL, MOTOR_TEST, ALWAYS) | |
| blackbox_high_resolution | OFF | |
| debug_mode | NONE | GYRO_SCALED |
| blackbox_disable_* | all logged | |

4.5 logs unfiltered gyro and RPM by default, so `debug_mode = GYRO_SCALED` is no longer needed for noise analysis. A more useful debug for Kyle might be `RPM_FILTER` or `FFT_FREQ` when checking filters.

---

## 3. Official tuning guidance (condensed)

**Filters with RPM filtering on** (DShot RPM Filtering guide)
- RPM filter does the heavy lifting; usually no tuning needed. It won't remove bearing/wind noise or fixed frame resonances, so keep the dynamic notch for resonances and keep some lowpass.
- Change one filter at a time. After each change: short hover, land, feel motor temps; then a normal flight and check temps again. Log before and after. Save `diff all` first.
- Ways to cut delay on a clean quad: raise gyro lowpass, increase RPM Q (above 750 not recommended), fewer dyn notches (count 1-2), higher dyn notch Q (avoid above ~750), use `rpm_filter_weights` (tri-blade example `100,0,80`).
- Use DShot300 at 4k PID loop (Kyle's setup matches).

**Freestyle Tuning Principles (docs mark it "work in progress", 5" suggestions)**: vbat_sag_compensation 40-70 (Kyle at 100), TPA 0.40-0.50 at 1600-1750, iterm relax RP incremental / setpoint / cutoff 7-12, anti gravity 3.5-5, idle 3-4%, thrust_linear 20-25, ESC PWM 48-96 kHz. Its PID table uses older-scale numbers, so treat as direction, not as values to paste.

**4.5 changes that matter for Kyle**
- Angle mode is much snappier (angle_feedforward), earth-referenced by default, and uses normal rates.
- Dimmable RPM harmonics (`rpm_filter_weights`).
- Low-throttle TPA and EzLanding (less bouncy landings, CLI only).
- Unfiltered gyro + RPM logged by default.

---

## 4. Blackbox logs

**Getting the file:** card in a PC (worked before, D:), or `msc` in the CLI to mount the SD over USB. Files are `LOGnnnnn.BFL` (one file can hold several flights, one per arm).

**Format** (Blackbox Internals): text header lines starting `H ` (firmware, field names, predictors, encodings, all settings), then binary frames: `I` (full keyframe), `P` (delta), `S` (slow: flight mode, failsafe), `G`/`H` (GPS), `E` (events: sync beep, disarm, log end). Fields use predictors (0 zero, 1 previous, 2 straight line, 3 average-2, 4 minthrottle, 5 motor[0], 6 increment, 8 1500, 9 vbatref, 10 last-time) and encoders (signed/unsigned VB, neg-14bit, Elias delta, TAG8_8SVB, TAG2_3S32, TAG8_4S16, null). Header lines also contain every PID/filter setting at the time of the flight, so each log documents its own tune.

**Tools**
- `blackbox_decode` (betaflight/blackbox-tools, Windows exe in releases): `blackbox_decode LOG00001.BFL` → `LOG00001.01.csv` per flight. Useful flags: `--index n`, `--unit-rotation deg/s`, `--unit-vbat V`, `--stdout`, `--limits`.
- Blackbox Explorer (web/desktop): spectrum and graphs, manual reading.
- PID Toolbox (third party): spectrograms and step response; the 4.5 notes recommend it.
- Kyle's PC already has a C# decoder `blackbox\tools\BBLog.cs` (used for analysis_LOG00003.txt).

**Watch-out from LOG00003:** about 9% of frames were flagged corrupt and only 25-75% of each 10 s window decoded cleanly. That points to SD write trouble or a decoder issue, and it limits how much the step response numbers can be trusted. Worth checking with the official `blackbox_decode` before tuning on it.

---

## 5. ESC configuration (ESC Configurator source)

**Supported firmware:** BLHeli_S and Bluejay (SiLabs EFM8 MCUs), AM32 (ARM). BLHeli_32 is not supported (closed, discontinued).

**How it reaches the ESC through Betaflight**
1. Open the FC's USB port (115200), MSP `MSP_SET_PASSTHROUGH` (245). The FC replies with the ESC count and switches into the 4-way interface. The FC must be rebooted (or `cmd_InterfaceExit`) to fly again.
2. 4-way frames: PC→FC start byte `0x2F`, FC→PC `0x2E`, then command, 16-bit address, param length, params, CRC16 XMODEM.
3. Commands: 0x30 TestAlive, 0x31 ProtocolGetVersion, 0x32 InterfaceGetName, 0x33 InterfaceGetVersion, 0x34 InterfaceExit, 0x35 DeviceReset, 0x37 DeviceInitFlash (select ESC n), 0x38 EraseAll, 0x39 PageErase, 0x3A DeviceRead, 0x3B DeviceWrite, 0x3D ReadEEprom, 0x3E WriteEEprom, 0x3F SetMode. Modes: 0 SiLC2, 1 SiLBLB (BLHeli_S/Bluejay), 2 AtmBLB, 3 AtmSK, 4 ARMBLB (AM32).
4. Read-only path to identify firmware: InitFlash(esc) → read the settings block → parse layout. Battery must be connected (ESCs need power); props off.

**Identifying firmware from the settings block**
- Bluejay / BLHeli_S layout (0xFF bytes): MAIN_REVISION 0x00, SUB_REVISION 0x01, LAYOUT_REVISION 0x02, ... `LAYOUT` 0x40 (16 chars, ESC target name), `MCU` 0x50, `NAME` 0x60 (16 chars, e.g. "Bluejay"). Bluejay layout revisions 200-209 (v0.9 to v0.22).
- AM32 layout (0xB0 bytes): BOOT_BYTE 0x00, LAYOUT_REVISION 0x01, BOOT_LOADER_REVISION 0x02, MAIN_REVISION 0x03, SUB_REVISION 0x04, NAME 0x05 (12 chars), then settings.

**Bluejay settings (latest layout)**
| Setting | Options / range | Default (v0.22) |
|---|---|---|
| Motor direction | normal / reversed / bidir variants | normal |
| Rampup start power (RPM_POWER_SLOPE) | 0.5%-29% | 10% |
| Min/max startup power | | 51 / 5 (raw) |
| Motor timing | 0°, 7.5°, 15°, 22.5°, 30° | 22.5° |
| Demag compensation | Off / Low / High | Low |
| PWM frequency | 24 / 48 / 96 kHz (or dynamic thresholds) | 24 with thresholds 96to48 = 85, 48to24 = 170 |
| Temperature protection | off, 80-140 °C | off |
| Brake on stop, braking strength | | off / 255 |
| Beep / beacon strength, beacon delay | 0-255, 1-10 min / infinite | 40 / 80 / 10 min |
| Power rating | 1S / 2S+ | 2S+ |
| Force EDT arm | on/off | off |
| Startup melody | 128 bytes | |

**AM32 settings:** direction, bidirectional mode, sinusoidal startup, complementary PWM, variable PWM frequency, stuck-rotor and stall protection, timing advance 0-22.5°, PWM frequency 24-48 kHz, startup power 50-150, motor KV 20-10220, motor poles 2-36, brake on stop, beep volume 0-11, low-voltage cutoff + threshold (250-350 = 2.5-3.5 V/cell), temperature limit 70-141 °C, current limit 0-202 A, brake strength, running brake, sine mode range/power, ESC protocol, startup melody.

**BLHeli_S:** older layout, similar fields (timing, demag, direction, beacon, brake on stop, startup power). Needs Bluejay (or BLHeli_S with a bidir patch) for RPM filtering. Kyle runs dshot_bidir ON with RPM filter, so the ESC is most likely Bluejay or AM32 (or BLHeli_32); a 60A 4-in-1 is more often AM32 or BLHeli_32.

**Risk levels for an ESC feature**
1. Read firmware and settings: low risk, needs battery, props off. Good first feature.
2. Change settings (write EEPROM): medium risk. Show before/after, Kyle's OK, keep a backup of the read block.
3. Flash firmware: high risk (can brick an ESC if the wrong target is picked). Leave to esc-configurator.com in Chrome unless Kyle explicitly wants otherwise.

---

## 6. Where the official tools fall short for a beginner, and what the helper does better

| Configurator / Blackbox Explorer | Claude helper |
|---|---|
| Shows hundreds of numbers, no "is this OK?" | Plain-words health report: "your gyro lowpass 1 is off, that's unusual, here's why it matters" |
| Blackbox Explorer shows a spectrum; you have to know what a good one looks like | Reads the log for you: noise peaks named (motor, frame resonance, prop wash), step response in words ("pitch overshoots 40%, a bit bouncy"), and one suggested change at a time |
| No memory of previous tunes | Tuning journal: every log, diff and change kept in project memory, with before/after comparison of the same metrics |
| Lets you set anything | Guard rails: Kyle's protected settings are never touched; every value checked against the 4.5.5 range table before it is offered; only profile 0 changed |
| Save is one click | Nothing saved without Kyle's OK. Each change block comes with a matching undo block and a `diff all` backup |
| Silent about setup traps | Pre-flight checks: battery-first cell count check, bidir DShot error rate, RPM filter active, SD card ready, log corruption check |
| Separate ESC tool, cryptic settings | Same helper reads ESC firmware and settings and explains them; writes are opt-in, flashing left to ESC Configurator |
| Generic advice | Advice fitted to Kyle: Angle-mode beginner, 6S 5", AE 2207 1960KV, tri-blade 51499, plus path to acro later |
