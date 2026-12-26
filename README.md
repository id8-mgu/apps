# Car apps for iDrive 8

Free apps for BMW M cars with an iDrive 8 head unit that has the [MGU Store](https://github.com/robertnisipeanu/mgu-store) on it. They follow the look of BMW's own menus.

| | App | What it does |
|---|---|---|
| <img src="icons/cabin_lights.png" width="56" alt=""> | [Cabin lighting](#cabin-lighting) | Gives each cabin light its own colour, apart from the roof |
| <img src="icons/car_lab.png" width="56" alt=""> | [Car Lab](#car-lab) | Shows what the car's software can tell an app |
| <img src="icons/fault_scanner.png" width="56" alt=""> | [Fault Scanner](#fault-scanner) | Reads the fault codes of every control unit, and shows messages and service dates |
| <img src="icons/gba.png" width="56" alt=""> | [GBA](#gba) | Plays Game Boy Advance games while you are parked |
| <img src="icons/performance.png" width="56" alt=""> | [Performance](#performance) | Times acceleration and braking, shows g-forces, and estimates power |
| <img src="icons/pong.png" width="56" alt=""> | [Pong](#pong) | Bat and ball with the iDrive controller while you are parked, alone or with a passenger |
| <img src="icons/seats.png" width="56" alt=""> | [Seats](#seats) | Moves the front seats from the screen while you are parked |
| <img src="icons/vitals.png" width="56" alt=""> | [Vitals](#vitals) | Engine temperatures, boost, warm-up, tyres and trips |

This is a hobby project, not made or approved by BMW. The apps are made for a BMW M2 (G87) with iDrive 8 and have not been tried in other cars. Use them at your own risk.

The screenshots were made on a computer with a stand-in for the car, so the values in them are examples.

## Installation

You need:
- a BMW with iDrive 8. iDrive 7 and iDrive 8.5 are not supported
- the [MGU Store](https://github.com/robertnisipeanu/mgu-store#install) on the head unit, which needs root access
- internet in the car
- for Cabin lighting, Seats and Car Lab's light and control unit checks: IterioDev Comfort, from [IterioDev/car-apps](https://github.com/IterioDev/car-apps)

Then, with the car parked:
1. Open the Store and go to **Sources**, then **Add source**.
2. Type `id8-mgu/apps` and choose **Releases**. No key is needed.
3. Pick an app and press **Install**.
4. Restart the head unit. On iDrive 8, a new app appears after a restart.

**Updates:** the Store shows new versions, and you press **Update all**. Nothing installs by itself.

**Removing an app:** use the Store's **Installed** page.

## Cabin lighting

![The His & Hers look, with pink on the passenger side and blue on the driver side](screenshots/cabin-lighting-looks.webp)

- **Colour:** tap a light in the picture, or pick an area: dash, tray, doors, feet or door panels. Set its colour, strength and brightness.
- **Effects:** steady, breathing, rainbow, fade and wave.
- **Looks:** M colours, Stealth, Midnight and His & Hers. You can save your own.
- **Drive modes:** a different look for M1, M2, the M modes and the engine settings.
- **Reactive:** lights that respond to warm-up, revs, the redline, boost, Sport, indicators, hazard lights, open doors and heated seats. All of these are off until you turn them on.
- **Options:** a welcome sweep, white footwells when a door is open, dimmer at night, off by day, share reports (see [Privacy](#privacy)), and left-hand or right-hand drive.

![The Colour page](screenshots/cabin-lighting-colour.webp)

![The Reactive page](screenshots/cabin-lighting-reactive.webp)

**Good to know**
- It needs IterioDev Comfort, with Comfort's own light colours turned off. Otherwise the two apps change the same lights.
- If the app stops, the car's own lighting comes back within about a minute.
- The roof lights cannot be set by the app. They stay as the car sets them.
- The M panels in the doors keep BMW's own colours until you pick one under **Panels**. Looks, effects and Reactive do not change them.

## Car Lab

![The Collect page after all eight checks](screenshots/car-lab-collect.webp)

A test app for people who write apps for the car.

- **Collect:** runs every check in one go and saves a report.
- **Guided test:** asks you to do one thing at a time, such as opening a door, and lists the signals that changed.
- **Wheel and pedals:** tests, while parked, whether the steering wheel, pedals, paddles and wheel buttons could control a game.
- **Sound test:** plays two short, quiet beeps while parked, one in place of your music and one over it, and asks if you heard each. It does not use the microphone. Neither has been heard in a car yet.
- **Signals:** shows 248 car signals live, and which of them your car answers.
- **Lights:** lists the interior lights and can light one at a time, so you can see where it is.
- **Car:** shows the head unit's state, the control units that answer, what apps can reach (including a Tailscale proxy, if you run one), a check for USB 4G sticks, and a touchscreen and controller test.
- **Show report as a code:** lets you read the report with your phone.
- **Home screen widget:** a test widget called Carlab test. A tap on it opens the app.
- **Share reports:** on from the start. It sends the app's own errors and anonymous usage numbers to the maker, see [Privacy](#privacy). You can turn it off under **Options**. **Pair this car** is only for the maker's own car.
- **Full screen:** tap the red arrow beside the open page to hide it. The menu buttons stay, and the main view uses the space. Tap a menu button or an empty part of the screen, or push the controller toward the menu, to bring the page back.

![Live signals, with the page hidden](screenshots/car-lab-signals.webp)

![The list of interior lights](screenshots/car-lab-lights.webp)

**Good to know**
- The widget has not been tried in a car yet, so it may not show up in the home screen's list. While it is on the home screen, the app stays running in the background, but it reads no car signals except the iDrive controller until you open it.
- It only reads, apart from the light tests. Those work only while the car stands still, and each light goes back to normal by itself.
- The light and control unit checks need IterioDev Comfort.

## Fault Scanner

![Fault codes found by a scan](screenshots/fault-scanner-codes.webp)

- **Faults:** scans every control unit that answers and lists its fault codes, with the ones that are active now in yellow. It works parked and while driving.
- **Each code** has its own page: what it means, what to do, its state, and the values the unit kept with it.
- **Clear:** clears one control unit at a time, after a question, and reads it again to show what came back.
- **Check Control:** the messages the instrument cluster is showing.
- **Service:** the service items, with how much is left and when each is due.
- **Full screen:** the red arrow hides the menu page. Tap a menu item to bring it back.
- **Options:** scan when the app opens (off from the start), and left-hand or right-hand drive.
- **Share reports:** on from the start, under Options. It sends the app's own errors and anonymous usage numbers to the maker, never your fault codes or the values kept with them, see [Privacy](#privacy). You can turn it off there.

![One fault code](screenshots/fault-scanner-detail.webp)

![Service items](screenshots/fault-scanner-service.webp)

**Good to know**
- It has been tested on a computer with made-up values, not in a car yet.
- **Do the first scan while parked.** The app opens its own diagnostic connection, also when IterioDev Comfort is running. Comfort's notes mention one head unit that restarted with a second connection open. If yours restarts, stop using the app.
- Clearing works only while the car stands still, with the engine off and the ignition on. Some control units, such as the engine and the brakes, may refuse. A code comes back if the fault is still there.
- Only a few codes have a description so far. The others show the code and its control unit, so you can look them up.
- The kept values are shown as the control unit sends them, not yet as a mileage or a speed.
- It does not replace a workshop. If a warning light is on, have the car checked.

## GBA

![The built-in Snake game, with the touch buttons on the driver's side](screenshots/gba-play.webp)

- **Full screen:** the game fills the main view, with touch buttons on the driver's side.
- **Games:** a small Snake game is built in. You can add your own.
- **Controls:** touch buttons, or the iDrive controller if you turn it on. While a game is full screen the app holds the controller, so the knob and presses go to the game. On the menu, push the controller toward the game picture to go straight back to it.
- **Save state:** keeps your place in a game, and loads it again later.
- **Parked only:** pauses the game when the car moves. It is on from the start, so please leave it on.
- **Options:** picture size, frame skip (Auto by default), a speed display, share reports (see [Privacy](#privacy)), and which side of the screen the gamepad sits on.

![The Controls page](screenshots/gba-controls.webp)

**Adding your own games**
1. Open the app once, so that it makes its folders.
2. Copy your `.gba` files to `data/gba/rom` in the app's folder on the head unit. You need root access for this.
3. Let every user read the files (`chmod 644`), then open the app again and look under **Games**.

No commercial games are included. Only use games you have the right to use.

**Good to know**
- **Speed:** the picture goes through the renderer's self-refreshing video path (frames in shared memory, the screen redraws on its own clock), which fixed the old slideshow. The readout in the corner shows the drawn frames per second and the game speed, where 1.0x is full speed. **Frame skip** on Auto drops only the picture on some frames while the game keeps running, so a heavier game holds its speed on a slower head unit by updating the screen a little less often.
- **Heavier games:** the simplest games run full speed. The most demanding ones (for example large role-playing games) can run below full speed on this head unit even with frames skipped, because the limit is the processor emulating the console, not the screen. The speed readout tells you where a given game stands.
- There is no sound yet.
- Saving inside a game is not kept after you close the app. Use **Save state** instead.
- USB controllers work only if the head unit shows them as a joystick, and the one these apps were made for does not.
- **Share reports:** on from the start, under Options. It sends the app's own errors and anonymous usage numbers to the maker, never your games, their names or your save states, see [Privacy](#privacy). You can turn it off there.

## Performance

![A finished run, with the page hidden](screenshots/performance-timer.webp)

- **Timer:** 0–60 mph, 0–100 km/h, 0–100 mph and the quarter mile, all from one run. Stop the car, then pull away. The clock starts by itself.
- **G-Force:** a live plot with a trail, and the highest left, right, braking and accelerating values.
- **Braking:** the distance and time from 60 mph and from 100 km/h to a stop. It starts by itself when you brake hard.
- **Dyno:** a power and torque curve from one full-throttle pull in 2nd, 3rd or 4th gear, at the wheels or at the engine, with DIN or SAE correction and the last run as a dashed line.
- **Options:** keep results or not, mph or km/h, car weight, left-hand or right-hand drive, and a switch for sharing reports.
- **Full screen:** the red arrow hides the menu page. Tap a menu item or the main view to bring it back.

![G-forces](screenshots/performance-g-force.webp)

![A stop from 60 mph](screenshots/performance-braking.webp)

![The dyno, compared with the last run](screenshots/performance-dyno.webp)

**Good to know**
- It has been tested on a computer with a pretend car, not on a drive yet. How exact the times and distances are depends on how often the car sends its speed.
- **Use it only where it is legal and safe,** such as a closed track, and never watch the screen while driving.
- **Power and torque are estimates** from the acceleration, the revs and the car weight you choose. Air drag and tyre losses are assumed values. "At the engine" also adds an assumed 15% for the gearbox and drive.
- A slope or wind changes the results. For the dyno, drive at a steady speed for a few seconds before the pull, so the app can allow for the slope.
- The correction uses the outside temperature from the car. The app does not read the air pressure, so it takes 1,013 hPa.
- Whether left and right are the correct way round has not been checked in a car.
- Braking distances are always in metres.
- It sends its own errors and anonymous usage numbers, unless you turn that off. Your times, distances, speeds and dyno runs are never sent. See [Privacy](#privacy).
- It only reads signals the car sends anyway, and does not need IterioDev Comfort.

## Pong

![A rally against the car](screenshots/pong-game.webp)

- **One player:** play against the car. Turn the iDrive controller to move your bat and press it to serve, or use the touchscreen. There are three levels, and the car misses more as a rally goes on.
- **Two players:** driver against passenger. One has the controller and the other the touchscreen, and you choose who has which.
- **Scores:** your top score, longest rally, and games won and lost. Your top score is your biggest win. Two player games do not count.
- **Controls:** bat speed, and which way the bat moves when you turn the controller.
- **Options:** curve shots, a rally counter, bat size, share reports (see [Privacy](#privacy)), and left-hand or right-hand drive.
- **Full screen:** the page is hidden while you play. When the game is paused, the red arrow hides it too.

![The Scores page](screenshots/pong-scores.webp)

**Good to know**
- It has been tested on a computer with a pretend car, not in a car yet. How quickly the bat follows the controller, and whether the controller and the touchscreen work well at the same time, is not known.
- It works only in Park, and pauses when the car moves or leaves Park. If the car does not send its gear, only the speed is checked.
- To pause, push the controller to the right or tap a menu button. A push to the left may be taken by the car's own menu.
- There is no sound.

## Seats

![The driver seat moving forward while its arrow is held](screenshots/seats-moving.webp)

- **Hold to move:** hold an arrow to move the backrest, height, front of the seat, or the whole seat. It stops when you let go.
- **Memories:** M1 to M3 for each seat. Press **Save**, then the place to save to.
- **Easy exit:** a position for getting out. The seat goes there when its door opens, and comes back afterwards.
- **Make room:** moves the passenger seat out of the way, and back again.
- **Options:** easy exit on or off, share reports (see [Privacy](#privacy)), and left-hand or right-hand drive.

![The Seats page](screenshots/seats-page.webp)

**Good to know**
- **This app moves motors, and it has not been tried in a car yet.** Try it parked, with nobody and nothing behind or in front of the seat, and keep a hand near the seat's own switches.
- The arrows, memories, **Easy exit** and **Make room** work only while the car stands still. If the speed is not known, they stay off.
- A held arrow stops within about a second if the app closes or loses contact with Comfort, and after 10 seconds in any case.
- Going to a saved position stops when you press any arrow, the car moves, or you leave the app. If the app itself crashes at that moment, Comfort finishes the move.
- With the iDrive controller, each press moves the seat one short step.
- It needs IterioDev Comfort, which drives the motors. Memories and easy exit are kept there, so its own Seats app shows the same ones.
- Easy exit is Comfort's own feature. It keeps working when this app is closed, until you turn it off under **Options**.
- Only seats that answer can be moved. A seat without position sensors moves, but has no memories, easy exit or **Make room**.

## Vitals

![The Engine page](screenshots/vitals-engine.webp)

- **Engine:** oil and coolant temperature, boost, revs, the charge of the 12 V battery and the temperature outside. Tap one to see it large, with its last minute.
- **Warm-up:** how far the oil and coolant have to go, and the rev limit you want to keep to until then.
- **Tyres:** pressure, target and temperature of each tyre, and a warning when one is well under its target.
- **Trips:** distance, time, average speed, fuel used, consumption and cost, for the last trip, today, 7 days and 30 days. Also the fuel in the tank and the range.
- **Full screen:** the red arrow hides the menu page. Tap a menu item to bring it back.
- **Options:** messages when the engine is warm or too hot, miles or kilometres, psi or bar, share reports (see [Privacy](#privacy)), the fuel price, and left-hand or right-hand drive.

![The Trips page](screenshots/vitals-trips.webp)

![The Tyres page, with one low tyre](screenshots/vitals-tyres.webp)

![The Warm-up page](screenshots/vitals-warm-up.webp)

**Good to know**
- This is an early version. It has been tested on a computer with made-up values, not in a car yet.
- It only reads. A value the car does not send shows as `--`.
- **Fuel used, consumption and cost** stay empty at first. The car counts the injected fuel without saying how much one count is, so the app compares the count with the tank until two comparisons agree, which takes about 12 litres. If the car does not send the count, only trips that use 8 litres or more get a figure, taken from the tank.
- Boost has not been compared with another gauge yet.
- Trips are counted from the time the app is installed, also while it is closed. A stop of up to ten minutes is part of the same trip.
- The rev limit is a reminder on the screen. It does not hold the engine back.
- The messages show only while Vitals is on the screen.

## Privacy

This section is the privacy policy. The apps have no accounts or adverts, and do not track you.

**The apps send anonymous usage numbers and their own errors to the maker, as described here.** This is on from the start, and you can turn it off in each app under **Options**, **Share reports**.

### What an app sends

- **Once a day:** the app's name and version, iDrive 7 or 8, whether the app was opened, and whether this is its first report ever and its first this month. After days without internet, it can also send the dates the app was used.
- **A random number, used once:** each day of use and each error can have its own, so that one sent twice, because the connection dropped, is counted once. A number is never used for a second day or error, so it does not link reports or say which car they came from.
- **When something in the app fails:** the error text, how often it happened, and up to 15 lines of the app's own log from just before it. The app takes out anything shaped like a VIN, a network address or an exact position first, and the service does it again.

These are errors in the app, not your car's fault codes. A report does not include your name, the VIN, an id of the car or the head unit, or where you are. An error text or log line can hold a value the app was working with at that moment, such as a temperature. Fault Scanner does not log fault codes or the values kept with them.

**Why:** to see how many cars use each app and which versions, and to find and fix faults.

**When:** only while the Store's internet is on for the app. What could not be sent waits on the head unit and goes at the next connection: at most 62 days of use and 40 different errors for each app.

**When it is off:** with **Share reports** off, nothing is sent, and what happened while it was off is not sent later. There is one gap, which the next update of each app closes: if the same error happens again after you turn sharing back on, the log lines from its first time can go with it.

### What is kept, and where

- The service runs on Cloudflare. It keeps daily and monthly totals, and one entry for each different fault. It does not keep single usage reports. It keeps the random numbers above in a scrambled form for about ten weeks, only to leave out repeats.
- Like any website, it sees your network address when the app connects. It does not store or log the address. It keeps a scrambled form of it for up to two days, only to limit how much one address can send.
- Faults and the daily totals are also kept in a private list on GitHub that only the maker, and the tools the maker uses to fix the apps, can read. They are not sold or used for adverts.
- GitHub counts how often each app is downloaded, and those counts are used too.

**Car Lab only:** a car that has been paired with a code only the maker has also sends Car Lab's whole report, after its tests or when you press **Send report**. This is for the maker's own car. A car that is not paired cannot send it. Without internet, up to five whole reports wait on the head unit and go at the next connection. Unpairing, or turning **Share reports** off, deletes them.

Because nothing in a report says which car it came from, a single report cannot be found or deleted afterwards. For questions, open an [issue](../../issues). Issues are public, so leave out anything private.

### What stays on the head unit

| App | Reads from the car | Keeps on the head unit |
|---|---|---|
| Cabin lighting | Interior lights, revs, oil temperature, torque, drive mode, indicators, doors, day or night, whether the car is awake, seat and steering wheel heating | Your colours, looks and options |
| Car Lab | The signals, lights and control units it lists | A report, and a recording if you start one |
| Performance | Speed, acceleration, revs, gear, outside temperature and the iDrive controller | Your results with their date and time, the last two dyno runs, and your options |
| Pong | Speed and gear, to play only in Park, and the iDrive controller | Your scores and options |
| Seats | Speed, and the seats' positions from Comfort | Which side the driver sits on. Comfort keeps the seat positions |
| Fault Scanner | Fault codes, Check Control messages, service items, and speed, revs and ignition before it clears codes | The last scan and your options |
| Vitals | Engine temperatures, revs, boost, injected fuel, battery charge, speed, tyre pressures and temperatures, fuel level, range, outside temperature, the pressure unit, and the iDrive controller | The start, end, distance, time and fuel of the last trip, daily totals for a month, today's highest boost and revs, and your options. No places |
| GBA | Speed, to pause the game while you drive, and the iDrive controller | Your games, save states and options |

- **Car Lab's report** leaves out the VIN, and the values of position, call, account and media signals. It does list the head unit's software, its open network ports (without your network addresses), which of its app files mention widgets, the car's answers to the sound test if you run it, and the USB devices plugged in. It leaves the car only if you copy it, scan its code or have paired the car, so look through it before you share it.
- **Errors:** the apps keep a list of their own faults on the head unit, with the VIN, network addresses and positions taken out, and send it as described above.
- **Other software has its own rules.** The MGU Store downloads the apps from GitHub and can send anonymous [usage statistics](https://github.com/robertnisipeanu/mgu-store#usage-statistics), which you can turn off in the Store. IterioDev Comfort is separate too.

If this changes, this section will say so first.

## Licence

This project's own code is under the [MIT licence](LICENSE). You can use, change and share it, as long as you keep the copyright notice.

The built-in Snake game is free for any use ([CC0](https://creativecommons.org/publicdomain/zero/1.0/)).

These parts belong to others and keep their own terms:

| Part | Used in | Terms |
|---|---|---|
| [idrive7-apps kit](https://github.com/cauliflowermossgrape/idrive7-apps) | All apps | MIT, [licence](kit-changes/LICENSE-idrive7-apps.txt) |
| [mGBA](https://github.com/mgba-emu/mgba) 0.10.3 | GBA | [MPL-2.0](https://github.com/mgba-emu/mgba/blob/0.10.3/LICENSE), used without changes. `apps/gba/build.sh` builds it from its source |
| Hind | Text, and the large digits in Pong | SIL Open Font License, [licence](kit-changes/OFL-Hind.txt) |
| Sarpanch | The large digits in Performance and Vitals | SIL Open Font License, [licence](apps/performance/NOTICE) |
| Noto Sans SC and Ubuntu | Text from the kit | SIL Open Font License and [Ubuntu Font Licence](https://ubuntu.com/legal/font-licence) |
| Cabin picture | Cabin lighting and its screenshots | BMW press photo, © BMW AG. No licence here covers it |
| Seat picture | Seats, its package and its screenshots | From BMW's iDrive 8 software, © BMW AG. No licence here covers it |

BMW, M and iDrive are trademarks of BMW AG. Game Boy Advance is a trademark of Nintendo. Pong is a trademark of Atari. This project is not connected to any of these companies.

## What is in this repository

- `apps/`: the code of each app
- `packages/`: the finished apps, which are also under [Releases](../../releases)
- `kit-changes/`: what the apps add to the idrive7-apps kit
- `icons/`, `screenshots/` and `store.json`: what the Store and this page show
