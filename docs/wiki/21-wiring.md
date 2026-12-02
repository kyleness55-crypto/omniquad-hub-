# Wiring

The Wiring tab (Library group) shows a picture of your flight controller and your ESC with the pads labelled, next to the pinout your quad's settings ask for.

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

## Coming later
A 3D model of the board where you click a pin to see what it's for, and then wiring the whole quad in 3D with the parts on your quad.

[Back to the guide](README.md)
