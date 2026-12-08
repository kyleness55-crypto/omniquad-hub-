# ExpressLRS tab

For ExpressLRS 3.x receivers and TX modules with WiFi (ESP8285 and ESP32 based, which is nearly all 2.4 GHz receivers). It's in the **ESC & radio** group. It talks to the receiver's own WiFi web page, the same one you can open in a browser.

## 1. Binding phrase check
Type the binding phrase you used. The app works out the 6-number UID that ExpressLRS makes from it (the same hash ExpressLRS uses). After **Check receiver**, it tells you whether the receiver has the same UID. If it doesn't, the receiver won't bind to a module that uses that phrase. Nothing is sent anywhere. A list of numbers like `1,2,3,4,5,6` is taken as a UID, like the ExpressLRS web page does.

## 2. Your receiver over WiFi
1. Props off. Power the quad with the radio **off** (or out of range). After about a minute the receiver starts its own WiFi and the LED blinks fast. With the radio on, you can also use **Enable WiFi** for the receiver in the ExpressLRS script on the radio.
2. On the PC, join the WiFi network **ExpressLRS RX** (password `expresslrs`). The internet stops while you're on it.
3. Click **Check receiver**. The app shows the device name, hardware target, firmware version (and whether a newer version is out), regulatory domain, UID, when it starts WiFi, and its serial speed.

The address is `10.0.0.1` on the receiver's own WiFi. If the receiver joined your home WiFi, use `elrs_rx.local` or its 192.168.x.x address. The app only talks to local addresses.

## 3. Update the receiver firmware
1. Build the firmware in the free **ExpressLRS Configurator**: pick your receiver, version, binding phrase and domain, then **Build** with the WiFi update or Local download method. It saves `firmware.bin.gz` for ESP8285 receivers or `firmware.bin` for ESP32.
2. Click **Pick firmware file…**. The app reads which hardware target is built into the file.
3. With the receiver checked (step 2), the app compares them. It refuses a file built for other hardware, a `.bin` where a `.bin.gz` is needed (or the other way round), or a file of the wrong size.
4. Click **Update receiver** and confirm. Keep the quad powered until the receiver LED blinks normally again.

The app never forces a mismatched file. If the receiver itself says the file doesn't match, nothing is changed: unplug the battery and plug it back in.

Keep the radio's module and the receiver on the same major version (3.x with 3.x). On 900 MHz the regulatory domain must match too.

Updating through the flight controller over USB (no WiFi) is planned for later.

[Back to the guide](README.md)
