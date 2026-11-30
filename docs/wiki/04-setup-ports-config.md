# Setup, Ports and Configuration

## Setup
- **Flight controller card:** board, firmware, battery (voltage and cell count), active PID profile, CPU load, what is blocking arming, and whether you have read-write access.
- **Quad model and accelerometer:** click **Start live view** to see a 3D quad tilt as you tilt the real one. The flight controller restarts once to start live view. **Reset heading** zeroes the yaw.
- **Calibrate accelerometer:** put the quad on a flat, level surface, don't touch it, then click. Angle mode uses this to know what "level" is, so calibrate if the quad drifts in Angle mode. The flight controller saves it by itself.
- **Backup:** a backup is saved every time you connect. **Open backups folder** shows them.

## Ports
One row per UART, as in Configurator: Serial RX, MSP, telemetry, peripherals (VTX SmartAudio/Tramp, GPS, camera) and baud rates. The app checks for clashes, such as two things on one UART or no Serial RX on an ELRS quad, before applying.

## Configuration
- **Beeper** and **DShot beacon:** tick which events beep, like Configurator. Also the beacon tone, and the names of the PID and rate profiles in use.
- **Resource remap (advanced):** which pad each function uses (`resource` lines). A full backup is taken before any pin change, and a pin can't be used twice.
Grouped like Configurator:
- **System configuration:** PID loop rate and gyro update rate.
- **ESC / Motor features:** DShot protocol, bidirectional DShot (needed for the RPM filter), motor poles, idle.
- **Board and sensor alignment:** only change this if the flight controller is mounted rotated.
- **Arming:** maximum arming angle and related settings.
- **Personalization:** craft name (shows in the OSD).

Settings you change are highlighted. Press **Apply** to send them, then **Save to FC** to keep them.

[Back to the guide](README.md)
