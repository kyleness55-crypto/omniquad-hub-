# Tuning your quad

## The idea
Tuning is a loop: **change one small thing, fly a pack, look at the log, repeat.** OmniQuad Hub keeps each step small and explained.

## PID Tuning tab
Three sub-tabs, as in Configurator:
- **PID Settings:** the PID table (P, I, D Min, D, Feedforward) and the **sliders**: master multiplier, PI gain, I gain, damping (D), dynamic damping, stick response (FF), pitch damping. With sliders on, moving a slider recalculates the numbers when you apply. Each setting shows a plain-words name and its CLI name.
- **Angle & Horizon (on PID Settings):** the self-level settings for Angle and Horizon modes, per PID profile: max tilt (`angle_limit`), self-level strength (`angle_p_gain`), stick response and smoothing, coordinated turns (`angle_earth_ref`), the Horizon settings, and Acro Trainer's max tilt. Each line shows the Betaflight 4.5 default. Acro Trainer itself goes on a switch in the Modes tab. Below it, **Level trim and arming angle** holds the global `acc_trim_pitch` / `acc_trim_roll` (if the quad drifts in Angle; calibrate the accelerometer on the Setup tab first) and `small_angle` (the most it can be tilted and still arm).
- **Rateprofile Settings:** rates and throttle mid/expo, with a **rates graph** like the Betaflight rates calculator:
  - one curve per axis (stick position to spin speed in degrees per second), worked out exactly like Betaflight for every rates type (Betaflight, Actual, Quick, KISS, RaceFlight);
  - center, half-stick and full-stick speeds in numbers, with plain words for how fast that feels;
  - **Compare with** Betaflight 4.5 defaults, a saved quad or any backup (dashed line). **Use these rates** puts the other rates into the tab as edits;
  - **Convert to ACTUAL rates** (shown when you use another rates type) puts the closest Actual rates in as edits, so the feel stays the same but the numbers are easier to read.
  Rates only matter in acro (and the acro part of Horizon). Angle mode uses angle_limit.
- **Filter Settings:** gyro and D-term filter sliders, dynamic notch and the RPM filter.

### Props and the RPM filter
At the top of Filter Settings, pick your prop's blade count (it's read from Build & Parts when it can be). For **tri-blade** props the app suggests `rpm_filter_weights = 100,0,80`. Tri-blades make strong noise at the motor frequency and at 3x it, but very little at 2x, so the 2nd harmonic isn't filtered (less delay) while the 3rd stays at 80%. For 2-blade props, or if you're unsure, it suggests the Betaflight default `100,100,100`. **Put this into the tabs** only adds edits: Apply sends them, and Save keeps them after you confirm. Fly a pack afterwards and compare the noise spectrum and motor temperatures.

**PID profiles:** the dropdown picks which PID profile you're editing. The badge at the top shows which one is active on the quad. The flight controller can pick a profile from the battery's cell count.

## Starting tune wizard
On the PID Tuning tab, the wizard suggests a starting tune from your parts (prop size, cells, motor kV, weight), before you have any logs. Click **Open wizard**, fill in the form and click **Suggest a starting tune**. Each change is shown with its reason. **Put the changes into the tabs**, check them, **Apply**, then **Save**.

## "Change the feel"
At the top of the PID Tuning tab, pick how the quad should feel: **Snappier sticks**, **Smoother sticks**, **More locked-in**, **Less bounce after flips**, **Less drift in wind** or **Softer for video**. It proposes **one small slider step** from your current tune and explains what to look for on the next flight. Undo is always "put the slider back".

## Presets
The Presets tab reads the official **betaflight/firmware-presets** library.
- Search or filter by category, read the description, and pick options where a preset offers choices.
- Every line is checked against the safety rules. `aux`, `serial` and `resource` lines are always skipped, so a preset can't remap your switches or ports.
- Save your own presets: they go in `Documents\OmniQuad Hub\presets`.

## A simple routine
1. Fly a pack with blackbox on: hover, a few throttle punches, stick snaps on each axis, and normal flying.
2. Check motor temperatures after landing. Warm is fine; too hot to hold means stop and look at filters.
3. Import the log and read the report ([Blackbox logs](12-logs.md)).
4. Make **one** change (a feel step or a slider), Save, and fly again.

[Back to the guide](README.md)
