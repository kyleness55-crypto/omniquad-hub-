# Blackbox and CLI

## Blackbox tab
Controls recording on the flight controller:
- **Device:** SD card or onboard flash.
- **Rate:** how many PID loops are logged. 1/2 or 1/4 is fine for tuning; higher rates fill the card faster.
- **Debug mode and logged fields.**
- **SD card info:** free space and card state.

To get logs onto your PC, take the SD card out and copy the `.BFL` files, or use **Import logs or backups…** on the Logs tab. Then see [Blackbox logs](12-logs.md).

## CLI
The Betaflight command line, with the [safety rules](03-safety.md) applied.
- Type a command and press Enter. `get <name>`, `diff`, `status` and `version` are always safe.
- Commands that change things ask you to confirm. Blocked commands are refused with a reason.
- **Pending block:** CLI lines that Claude or a guide gives you land here first. Use **Send next line** to go one at a time, or **Send all**. Nothing is sent until you click.
- **Pasting a block:** paste several lines into the box and each line is sent as its own command, in order. Blank lines and `#` comments are skipped, an unfinished last line stays in the box for you to check, and `save` still asks first. Put `save` last, because the FC restarts right after it.
- `save` asks to confirm and restarts the flight controller. Leaving the CLI also restarts it, as in Configurator.

[Back to the guide](README.md)
