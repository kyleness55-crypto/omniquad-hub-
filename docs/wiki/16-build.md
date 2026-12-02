# Build & Parts and 3D Build

## Build & Parts
- **Your quad now:** frame, motors, props, flight controller, ESC, camera, VTX, antenna, receiver and battery, with weights, specs and buy links. Unknown values are left blank rather than guessed.
- **Totals:** known all-up weight and which parts still need weighing. Weigh the quad with a battery for the real number.
- **Fit checks:** mounting patterns (stack, motors), maximum prop size, camera width and arm thickness.
- **Remove from my quad** takes a part off your build; it stays in the catalog.

## Parts catalog
A shared list of parts (frames, motors, props, flight controllers, ESCs, cameras, VTX, antennas, receivers, radios, batteries and hardware).
- Pick a type, search, and tick **On my quad** for the parts you have.
- **Updates:** the app checks for a newer catalog in the background, a few seconds after it starts (or once a day, or never: your choice). Only the part types that changed are downloaded, each is checked against the catalog's checksum, and a failed download changes nothing. **Check now** checks straight away.
- Numbers marked **checked** were compared with the maker's spec sheet; **unconfirmed** ones came from a listing.

## Adding your own parts
Open **Add a part**:
- **Let Claude read the specs:** paste a product link, or copy the listing text and paste it. Store pages like Amazon often block apps, so pasted text works best. Claude only fills in numbers it can see. Check them, fix anything wrong, then **Save part**. Uses your Claude key (a few cents).
- **By hand:** pick the part type and fill in what you know. Blank fields stay blank.
- **Edit** a part on your quad or in the catalog. Editing a catalog part saves your own copy, so catalog updates never undo it.
- Every spec of a part is editable: the main ones for its type, then **Other specs** (anything else the part has). Add your own with the empty row at the bottom (for example "input voltage V" = "7-26"), remove one with ✕, or clear a value to remove it.
- On the **3D Build** tab, ✎ next to each part opens the same spec editor in place. Save and the model, weight and stats update straight away.
- **Share** sends one of your parts to the shared catalog: it opens a pre-filled GitHub issue for review (needs a free GitHub account). Once it's merged, everyone's app picks it up on its next catalog check.

Your parts are kept in `Documents\OmniQuad Hub\user-parts.json`, so catalog updates never erase them. Parts Claude finds in the chat can still be added with **Add to my parts list**.

## 3D Build
A planning picture of the quad built from your parts. Drag to turn, scroll to zoom, and use the 3/4, Top, Front and Side view buttons. Click a part to see what it is.

Swap any part in the **Parts** list and the **Stats** update:
- All-up weight, max thrust and **thrust-to-weight**: under 4 feels sluggish, 6 to 10 is lively freestyle, over 12 is very punchy.
- Hover throttle %, rpm and peak current against what the battery can give.
- **Flight time** estimates for hovering and for normal flying.

Sizes are close, not exact. Nothing here changes the quad.

[Back to the guide](README.md)
