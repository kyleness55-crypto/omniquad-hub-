# OSD, Video Transmitter, LED Strip and Sensors

## OSD
- **Video and units:** PAL or NTSC, metric or imperial.
- **Alarms:** RSSI/link quality, capacity, flight time, altitude.
- **Preview:** a goggle-sized grid shows where each element sits. Turn elements on or off and set their position.

## Video Transmitter
- **Band, channel and power** from your VTX table, shown with the frequency in MHz. Pick a channel that doesn't clash with friends flying with you.
- **Power on a switch:** the `vtx` ranges that change power from an AUX switch, and **VTX PIT MODE** (lowest power for the bench).
- **Other VTX settings:** for example `vtx_low_power_disarm`, which keeps power low until you first arm.
- The app reads `vtx_info` from the VTX when SmartAudio/Tramp is working.

For parks, 25-200 mW is usually plenty. Don't run high power on the bench without a fan: the VTX gets hot.

## LED Strip
A 16 x 16 grid like Configurator. Place LEDs, pick each one's function (colour, warnings, arm state and others), overlays and colours. Only matters if LEDs are wired to the flight controller.

## Sensors
Live graphs of the gyro (deg/s), accelerometer (g) and barometer altitude. Tap the frame and watch the gyro: a quiet trace when still means good mounting. Live view restarts the flight controller once.

[Back to the guide](README.md)
