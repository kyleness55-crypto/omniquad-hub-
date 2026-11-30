# Blackbox logs

## Getting logs in
Click **Import logs or backups…** on the Logs tab (or the Backups tab) and pick `.BFL`/`.BBL` files from the SD card. They are copied to `Documents\OmniQuad Hub\logs`. A file can hold several flights; each is analysed separately.

## The report
Click **Analyze** on a log. You get:
1. **Full flight:** Ideal (setpoint, blue) vs Recorded (gyro, orange) for roll, pitch and yaw, with the average miss. When orange follows blue closely, the quad does what you ask.
2. **Biggest stick snap:** a zoom on the fastest move per axis, with the delay in ms.
3. **Step response:** how the quad answers a sudden stick move, compared with an ideal curve. Overshoot (going past, then back) and delay are shown in numbers.
4. **Noise spectrum:** how much the frame vibrates at each frequency, before filtering. Tick **log scale** to see small peaks.
5. **Noise vs throttle:** a heatmap, with throttle up the side and frequency along the bottom.
   - A **bright line that slants** as throttle rises is motor or prop noise. The RPM filter follows it.
   - A **straight vertical line** is frame resonance, or something loose such as an arm, a screw, the stack or the camera.
6. **Checks:** plain-words findings such as "main noise around X Hz", hot motors, bounce-back, motor saturation or a bent prop.

## Log viewer
Click **Open the log viewer** in section 6.
- **Play/Pause**, speed (0.25x-1x), window (0.5-10 s), and a slider to scrub to any moment.
- Shows roll, pitch and yaw (Ideal vs Recorded) plus motors and throttle, with a cursor at the current time.

### Sync your goggle video (DVR)
1. Click **DVR video** and pick the recording from your goggles.
2. Find a moment you can spot in both, for example the arming beep or the first throttle punch.
3. Note the time of that moment in the video and in the log. Set **Log starts at … s in the video** to the difference (video time minus log time). Goggles usually start recording before you arm, so this is normally a positive number.
4. Play: the video and graphs move together, so you can see what the quad was doing when a wobble happened.

[Back to the guide](README.md)
