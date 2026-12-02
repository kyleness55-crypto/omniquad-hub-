# Wiring

The Wiring tab (Library group) shows how everything on your quad connects. It has four views:

- **Connections:** a diagram with the FC in the middle and wires out to the receiver, VTX, camera, GPS, LED strip, buzzer and the ESC, with the battery and motors under the ESC. Wire colours: blue signal, red power, grey ground, yellow video. Hover a wire for details. Part names come from the parts ticked "on my quad" in Build & Parts. Below it, each part's wires are listed, with power tips.
- **FC diagram:** the flight controller on its own, every pad group (UARTs, motor outputs, power, video, LED, buzzer...) with what each pad does on this quad. Filled pads are in use, dashed ones are free, so you can see which UART is free for a GPS. It's grouped by job, not drawn where the pads sit: the maker's diagram shows that.
- **Wiring wizard:** one part at a time (ESC and battery first, then receiver, VTX, camera...). Each wire to solder, with the pad and tips. Tick each wire as you go; ticks are saved with this quad. If you've labelled your FC picture, each step shows those pads on it. It ends with the checks before the first battery: look for solder bridges, test for a short, smoke stopper, then confirm the receiver, video and motors in the app.
- **Pictures & labels:** your FC and ESC pictures with pad labels, next to the pinout (below).

## Pictures
Each board has three ways to get a picture:
- **From a file:** a PNG, JPG or WebP on your PC.
- **From a link:** paste the address of a picture from the maker's site or any other site, and the app downloads it. Right-click the picture in your browser and pick **Copy image address**. A link to a web page won't work, only a link to the picture itself.
- **Paste:** right-click the picture in your browser, pick **Copy image**, then press **Paste** (or Ctrl+V on the Wiring tab). Some shops, Amazon included, block apps from downloading, so this is the surest way.

The maker's wiring diagram from the manual or product page is usually the best picture. Pictures stay on your PC (Documents\OmniQuad Hub\wiring) and are never shared.

## Labels
- Click a spot on the picture to label it. Pick the pad (the list offers the pads from your pinout first) and type what goes there.
- Or press **Place** next to a line in the pinout, then click that pad on the picture.
- Click a label to change or remove it. **Numbers only** hides the names on a crowded picture.
- Removing a picture keeps the labels, so a new picture of the same board lines up again.

## Pinout
The list is worked out from your quad's own settings: which UART has the receiver, VTX, GPS or ESC telemetry, the motor outputs, LED strip, buzzer, camera control, battery voltage and current sensing. It uses the connected quad, the practice quad, or the last settings the app saw.

- TX on the FC goes to RX on the other part, and RX goes to TX.
- SmartAudio and Tramp use only the TX pad. ESC telemetry uses only the RX pad.
- The pin in grey (for example A02) is the processor pin from `resource`. You don't need it to solder. It helps when you move a function with the resource remap on the Ports tab.
- The list can't see what is actually soldered. Check the board maker's diagram, and check the ESC plug's pin order on both ends: brands differ.

## Saved with each quad
Pictures and labels belong to the current quad. **Save this quad** on the Home tab keeps them with that quad, and **Switch to** brings them back.

## Pin names and the live check
Next to each FC pad the diagram shows the processor pin (for example UART2 TX **A02**), from the quad's `resource` list. With the quad connected (battery in, props off, radio on), **Check live** reads what the quad actually sees and marks each part on the diagram: green working, red problem, amber look yourself.
- Receiver: signal or no signal (RXLOSS).
- VTX: whether the FC can talk to it (SmartAudio/Tramp).
- GPS: satellites seen.
- ESC: which motors answer over bidirectional DShot, and the battery voltage the FC reads.
Nothing is changed on the quad.

## Adding other parts
**Add a common part** (on Connections, and as the first step of the wizard) plans a part the quad doesn't have set up yet: GPS with compass, HD video (DJI, Walksnail, HDZero), analog VTX (SmartAudio or Tramp), analog camera, ELRS/Crossfire receiver, Bluetooth module, ESC telemetry, LED strip, buzzer, camera control, an action-camera BEC, and the low-ESR capacitor.
- Pick the exact part from the parts library when it's listed (your own parts too).
- Parts that need a UART only offer UARTs with the right pads free.
- Planned parts show dashed on the diagram and get their own wizard step.
- **Set up in CLI** puts the lines that turn on its port in the CLI box (for a GPS: the port, `feature GPS` and the GPS settings). You send them and save, with the usual checks.

## Diagrams follow your settings
The diagrams and the wizard come from your Ports, Motors and Configuration settings. Adding a new part? Set its port first (for example GPS on a free UART), then the wizard shows its wires.

## Coming later
A 3D model of the board where you click a pin to see what it's for, and then wiring the whole quad in 3D with the parts on your quad.

[Back to the guide](README.md)
