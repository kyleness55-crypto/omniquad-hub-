# Power, Failsafe, GPS and Receiver

## Power & Battery
- **Battery:** min, max and warning cell voltages, and the cell count detection.
- **Voltage meter / current meter:** scale and offset. Only change the scale if the OSD voltage disagrees with a multimeter.

## Failsafe
What the quad does when it loses the radio signal:
- **Stage 1 (signal lost):** a short guard time where the quad holds the last stick values.
- **Stage 2:** after that, **Drop** (motors stop, the usual choice for freestyle) or **Land** (a set throttle for a set time).

With ExpressLRS the receiver stops sending when the link is lost, and Betaflight takes over. So failsafe is set here, not on the radio. Test it with props off: arm, switch the radio off, and check the motors stop.

## GPS
Only matters if you have a GPS fitted: protocol, auto config and GPS Rescue settings. With the live view on you see fix type, satellites, position and speed.

## Receiver
- **Receiver:** protocol (CRSF for ExpressLRS), channel map (`AETR1234` is normal for ELRS and EdgeTX).
- **RSSI:** where signal strength comes from (ELRS sends link quality over CRSF).
- **RC smoothing:** leave on automatic unless you know why.
- **Stick limits and deadband.**
- **Live preview:** click **Start live view** and move the sticks and switches. Each bar should follow your radio. Roll, pitch and yaw centre near 1500; throttle runs about 1000-2000.

[Back to the guide](README.md)
