# Motors and the motor test

## Motor settings
- **Mixer and output:** quad X, motor direction ("props in" or "props out"), output protocol. Motor direction and `motor_output_reordering` are protected.
- **Throttle:** idle (dynamic idle in rpm), and the throttle limit. `motor_output_limit` is protected.

## Motor order and direction wizard
Like Configurator's reorder wizard. Props off, battery in, live view on.
1. **Find motor order:** each motor spins slowly (10 %) in turn; click the corner that's spinning. If the order is wrong, **Apply new order** takes a full backup and sets `motor_output_reordering`. Press **Save** (the FC reboots).
2. **Check spin direction:** each corner spins in turn and the app shows which way it should turn (props in or props out, from `yaw_motors_reversed`). Answer right or wrong; for wrong ones it tells you to reverse that motor on the ESC tab.

## Motor test
Use it to check each motor spins, in the right place and the right direction.

1. **Take the props off.** Every time, no exceptions.
2. Plug in the battery, then USB, then connect in Betaflight mode.
3. On the Motors tab click **Start live view**.
4. Tick **Props are off**, then click **Start motor test**. It refuses to start without a battery.
5. Raise one motor slider a little, about 1050-1100 is plenty, and check which motor spins.
6. Click **STOP ALL MOTORS** when done.

Limits: a **35% maximum** (1350) and a watchdog that stops the motors if anything goes quiet. Motors also stop if you leave the tab, switch windows or stop live view. The numbers on the props in the Setup tab's 3D model are Betaflight's motor numbers.

If a motor spins the wrong way, fix it in the [ESC tab](13-esc.md) or with Betaflight's motor direction setting. The app leaves direction alone unless you change it yourself.

[Back to the guide](README.md)
