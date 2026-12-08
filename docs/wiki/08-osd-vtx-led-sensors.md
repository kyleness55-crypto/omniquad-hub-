# OSD, Video Transmitter, LED Strip and Sensors

## OSD
- **Video and units:** PAL or NTSC, metric or imperial.
- **Alarms:** RSSI/link quality, capacity, flight time, altitude.
- **Preview:** a goggle-sized grid shows where each element sits. Turn elements on or off and set their position.

## Video Transmitter
- **OSD warnings, statistics and timers:** tick which warnings and post-flight stats show, and set each timer's source, precision and alarm. More alarms (link quality, temperatures, ESC RPM/current) and OSD profile names are there too.
- **Band, channel and power** from your VTX table, shown with the frequency in MHz. Pick a channel that doesn't clash with friends flying with you.
- **Channel planner (flying with friends):** say how many pilots need a channel and type any frequencies already taken. The app picks channels that are far apart and don't mix into "ghost" signals (intermodulation, IMD), using your VTX table (or the standard A, B, E, F and Raceband channels). **Stay in 5725-5875 MHz** keeps picks inside the 5.8 GHz ISM band where possible. **Put on my quad** sets band and channel as edits. It also checks your current channel against the taken ones. Check which channels and power levels are allowed where you fly.
- **Power on a switch:** edit the `vtx` rules that change power (and optionally band/channel) from an AUX switch. Each rule says "when AUXn is between X and Y, set power to Z"; leave band and channel on *no change* for a plain power switch. **Add rule** and **Remove** work like the Adjustments tab. Rules can't use an AUX channel locked in your My quad profile. **VTX PIT MODE** (lowest power for the bench) is set on the Modes tab.
- **Power levels:** the VTX table's labels and values can be edited (add or remove levels too). Values must match what your VTX expects; the app asks before sending them.
- Settings that are lists (for example `motor_output_reordering`) can now be edited on any settings tab as comma-separated numbers, checked for length and range.
- **Other VTX settings:** for example `vtx_low_power_disarm`, which keeps power low until you first arm.
- The app reads `vtx_info` from the VTX when SmartAudio/Tramp is working.

For parks, 25-200 mW is usually plenty. Don't run high power on the bench without a fan: the VTX gets hot.

## LED Strip
A 16 x 16 grid like Configurator. Place LEDs, pick each one's function (colour, warnings, arm state and others), overlays and colours. Only matters if LEDs are wired to the flight controller.

## Sensors
Live graphs of the gyro (deg/s), accelerometer (g) and barometer altitude. Tap the frame and watch the gyro: a quiet trace when still means good mounting. Live view restarts the flight controller once.

[Back to the guide](README.md)
