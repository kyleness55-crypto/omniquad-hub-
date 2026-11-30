# Radio tab (EdgeTX + ExpressLRS)

Works with EdgeTX 2.6 or newer: RadioMaster TX12 / TX12 MK II, Zorro, Boxer, Pocket, MT12, GX12, TX16S, Jumper T-Pro, T-Lite, T20, T14, T15, BetaFPV LiteRadio 3 Pro, iFlight Commando 8 and other EdgeTX radios. It reads the same files EdgeTX Companion does.

## Connect
1. Turn the radio on and plug its USB cable into the PC.
2. On the radio screen pick **USB Storage (SD)**.
3. In the app pick **Radio (EdgeTX)** in the Mode dropdown and click **Connect** (or use **Connect radio** on the Radio tab). The app finds the radio's SD card by itself. If it doesn't, use **Pick the drive myself…**.

The radio and the quad can both be connected at once. That's the best way to check switches live.

## What you can change
- **Model:** pick any model on the radio. The one selected on the radio is marked.
- **Channel mapping (mixes):** which switch drives each channel from CH5 to CH16. Change the source, **Add** a channel, or **Remove** one. **CH1-4 are the sticks and are locked.**
- **Rates and expo** for each stick input. With Betaflight, leave these at 100% rate and 0% expo and set rates in Betaflight instead.
- **Timers:** the countdown time and the switch that runs them.
- **Model name.**

## Check against Betaflight
- **AUX1 is CH5**, AUX2 is CH6, and so on.
- The table shows each channel, what drives it, what Betaflight uses it for, and what turns on in **each switch position**, for example "SA down 2012: ARM".
- Betaflight's modes come from the connected quad, or your latest backup.
- With the quad connected and live view on, the current position of each switch lights up.
- It warns about:
  - ARM on a push button, or ARM not reachable
  - a mode that's on in every position
  - a channel Betaflight uses that the radio doesn't send (it sits at 1500, which can leave a mode stuck on)
  - a stick on an AUX channel
  - ExpressLRS Hybrid switch mode on CH5

## Writing to the radio
1. Make your changes; they're highlighted.
2. **Review changes**: you see each change in words, warnings, what moves on the quad, and the Betaflight check *after* the change.
3. **Write to radio** and confirm. The app copies the model file to `Documents\OmniQuad Hub\radio-backups`, writes only the lines that changed, and reads the file back to check.
4. **Unplug the USB** so the radio loads the change. Check the mixes on the radio screen.
5. With the quad connected (props off), check ARM and every switch in the Modes tab before flying.

**Put back** in "Model backups" restores an earlier copy. The current file is backed up first.

## Live sticks without a quad
Plug in again and pick **USB Joystick (HID)** on the radio, then **Start joystick view**. You'll see the axes and buttons move. Windows only shows the joystick after the first movement.

## ExpressLRS settings
Packet rate, power and telemetry are stored **inside the ELRS module**, not in the model file. The PC can't reach them through the radio's USB, so set them on the radio:
1. **SYS > Tools > ExpressLRS**.
2. **Packet Rate:** 250Hz is a good start for park flying; 500Hz feels sharper. For 500Hz or more, set **MDL > External RF > Baud rate** to at least 921k.
3. **Telem Ratio:** Std.
4. **Switch Mode:** Hybrid (default; CH5 is on/off only) or Wide (more positions on every AUX channel).
5. **TX Power:** for example 250mW max with **Dynamic** on.
6. **Bind:** only needed without a bind phrase.

**Module web page** (firmware updates, bind phrase): in the ELRS script pick **WiFi Connectivity > Enable WiFi**, join the **ExpressLRS TX** network (password `expresslrs`), then click **Open the module page**.

[Back to the guide](README.md)
