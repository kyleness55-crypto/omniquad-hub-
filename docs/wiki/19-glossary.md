# Glossary

| Term | Meaning |
|---|---|
| **AUX1, AUX2…** | Switch channels as Betaflight sees them. AUX1 = radio CH5. |
| **Acro (rate) mode** | No self-levelling: the sticks set rotation speed. Used for freestyle flips and rolls. |
| **Angle / Horizon** | Self-levelling modes. Angle never flips; Horizon levels near centre stick and flips at full stick. |
| **Bidirectional DShot** | The ESCs report motor rpm back to the flight controller. Needed for the RPM filter. |
| **Blackbox** | The flight recorder: logs gyro, sticks, motors and more to the SD card or flash. |
| **CLI** | Betaflight's text command line. |
| **CRSF** | The serial protocol ExpressLRS and Crossfire use between receiver and flight controller. |
| **D (damping)** | Resists fast changes. Stops bounce-back and overshoot, but amplifies noise and heats motors. |
| **DFU / bootloader** | The flight controller's flashing mode. |
| **`diff all`** | Every setting that differs from defaults. This is what a backup is. |
| **DVR** | Video recorded by your goggles. |
| **Expo** | Softens the stick around centre for finer control. |
| **Feedforward (FF)** | Reacts to how fast you move the stick, for a sharper response. |
| **Gyro** | The sensor that measures rotation (Recorded, orange, in the logs). |
| **I (integral)** | Fixes slow drift, for example holding an angle in wind. |
| **Overshoot** | Going past the target after a stick snap, then coming back. |
| **P (proportional)** | The main correction force toward what you asked for. |
| **Packet rate** | How often ELRS sends stick data (for example 250Hz or 500Hz). Higher feels sharper; lower reaches further. |
| **PID profile** | A set of PID and filter settings. Betaflight has several and can pick one by battery cell count. |
| **Pit mode** | The VTX sends at the lowest power on the bench. |
| **Rates** | How fast the quad rotates at full stick. |
| **RPM filter** | Removes motor noise at the exact motor frequencies (needs bidirectional DShot). |
| **Setpoint** | What your sticks ask for (Ideal, blue, in the logs). |
| **Step response** | How the quad answers a sudden stick move. |
| **TWR** | Thrust-to-weight ratio. |
| **VTX** | Video transmitter. |

[Back to the guide](README.md)
