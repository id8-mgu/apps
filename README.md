# Car apps for iDrive 8

Free apps for BMW M cars with an iDrive 8 head unit and the [MGU Store](https://github.com/robertnisipeanu/mgu-store).

| | App | What it does |
|---|---|---|
| <img src="icons/cabin_lights.png" width="56" alt=""> | [Cabin Lighting](#cabin-lighting) | Sets the colour of each cabin light, apart from the roof |
| <img src="icons/fault_scanner.png" width="56" alt=""> | [Fault Scanner](#fault-scanner) | Reads fault codes, Check Control messages and service dates |
| <img src="icons/gba.png" width="56" alt=""> | [GBA](#gba) | Plays Game Boy Advance games while parked |
| <img src="icons/mtube.png" width="56" alt=""> | [MTube](#mtube) | An unofficial client for YouTube, with casting from your phone |
| <img src="icons/performance.png" width="56" alt=""> | [Performance](#performance) | Times acceleration and braking, shows g-forces and estimates power |
| <img src="icons/phone_mirror.png" width="56" alt=""> | [Phone Mirror](#phone-mirror) | Shows your iPhone's screen in the car while parked |
| <img src="icons/pong.png" width="56" alt=""> | [Pong](#pong) | Bat and ball with the iDrive controller, for one or two players |
| <img src="icons/seats.png" width="56" alt=""> | [Seats](#seats) | Moves the front seats from the screen while parked |
| <img src="icons/ui-elements-d.png" width="56" alt=""> | [UI Elements](#ui-elements) | Optional. Gives these apps' menus iDrive's own icons and background |
| <img src="icons/vitals.png" width="56" alt=""> | [Vitals](#vitals) | Engine temperatures, boost, warm-up, tyres and trips |

The apps are not made or approved by BMW, MTube is not made or approved by YouTube or Google, and Phone Mirror is not made or approved by Apple. They are made for a BMW M2 (G87) and have not been tried in other cars. Use them at your own risk.

Press the arrow under an app to see what it does. The screenshots were made on a computer, so the values in them are examples.

## Installation

You need:
- a BMW with iDrive 8 (not 7 or 8.5)
- the [MGU Store](https://github.com/robertnisipeanu/mgu-store#install) on the head unit, which needs root access
- internet in the car
- IterioDev Comfort, from [IterioDev/car-apps](https://github.com/IterioDev/car-apps), for Cabin Lighting and Seats

With the car parked:
1. In the Store, go to **Sources**, then **Add source**.
2. Type `id8-mgu/apps` and choose **Releases**. No key is needed.
3. Pick an app and press **Install**. MTube also needs **MTube service**, and Phone Mirror needs **Phone Mirror service**. **UI Elements** is optional and works for all the apps with the shared menu.
4. Restart the head unit. New apps appear after a restart.

The Store shows new versions, and you press **Update all** to install them. To remove an app, use the Store's **Installed** page.

All the apps except UI Elements send anonymous usage numbers and their own errors to the maker unless you turn off **Share reports** under **Options** (**Settings** in MTube). [Privacy](#privacy) says exactly what is sent.

All the apps with a screen, except MTube, share one menu, which looks and works like iDrive 8's own. It is on the left. Tap the main view to hide the list, and tap again to bring it back. The iDrive controller works too: turn and press to choose, push toward the menu buttons to reach them, and push the other way to hide the list. **Menu side** under **Options** moves the menu to the right. In Performance, Pong, Seats and Vitals, closing the app with the controller has only been tested on a computer. The apps draw their own menu icons and background, or show iDrive's own if [UI Elements](#ui-elements) is installed.

## Cabin Lighting

Needs IterioDev Comfort. Turn off Comfort's own light colours, or the two apps will change the same lights.

<details>
<summary>What Cabin Lighting does, with screenshots</summary>

![The His & Hers look, with pink on the passenger side and blue on the driver side](screenshots/cabin-lighting-looks.webp)

Tap a light in the picture, or pick a group under **Light**, then set its colour, strength and brightness. Lights can stay steady, breathe, fade, wave or run through a rainbow. There are four ready-made looks, you can save your own, and each drive mode can have a different one.

The Reactive page makes the lights respond to things like revs, warm-up, boost, indicators, open doors and heated seats. All of that is off until you turn it on. Options has a welcome sweep, white footwells when a door opens, and dimming at night or off by day.

<img src="screenshots/cabin-lighting-colour.webp" width="49%" alt="The Colour page"> <img src="screenshots/cabin-lighting-reactive.webp" width="49%" alt="The Reactive page">
<img src="screenshots/cabin-lighting-hidden.webp" width="49%" alt="The whole cabin with the list hidden">

- If the app stops, the car's own lighting comes back within about a minute.
- The M panels in the doors keep BMW's own light until you pick a colour for them or choose a look. The ready-made looks light them white, except Stealth, which turns them off. Effects and Reactive do not change them.
- Tap the picture beside the lights to hide the list, and again to bring it back. Tap a light while it is hidden to open its colours. Hiding the list has only been tested on a computer.
- One light alone can only be picked by touch. With the controller you pick a group, such as the footwells.

</details>

## Fault Scanner

**Do the first scan while parked.** The app opens its own diagnostic connection, even when IterioDev Comfort is running. Comfort's notes mention a head unit that restarted with a second connection open. If yours restarts, stop using the app.

<details>
<summary>What Fault Scanner does, with screenshots</summary>

![Fault codes found by a scan](screenshots/fault-scanner-codes.webp)

Scans every control unit that answers and lists its fault codes, with the active ones in yellow. Each code has a page with its state and the values stored with it. About 300 codes are explained in our own words, such as those for mirrors, lights, wipers, the battery, parking sensors, audio and the front camera. Any other code says what its control unit looks after, whether the fault is there now and what to do. The same number can mean something else in another type of control unit, so the app asks each unit with codes for its type, and says so when it is not sure.

You can clear codes one control unit at a time. The app asks first, then reads the unit again to show what came back. It also shows the instrument cluster's Check Control messages and what service is due.

<img src="screenshots/fault-scanner-detail.webp" width="49%" alt="One fault code"> <img src="screenshots/fault-scanner-service.webp" width="49%" alt="Service items">

- Scanning while parked, Check Control, Service and the menu have worked in one car. Clearing codes, scanning while driving and the newer way to read stored values have not been tried in a car.
- Clearing needs the car standing still, the engine off and the ignition on. Some units, such as the engine and brakes, may refuse. A code comes back if the fault is still there.
- Stored values are shown as the control unit sends them, not as a mileage or a speed.
- It does not replace a workshop. If a warning light is on, have the car checked.

</details>

## GBA

Comes with a small Snake game. You add your own games, which needs root access. The game pauses when the car moves, so please leave **Parked only** on.

<details>
<summary>What GBA does, with screenshots</summary>

![The built-in Snake game, playing beside the shared menu, with the on-screen buttons](screenshots/gba-play.webp)

A Game Boy Advance emulator. The game plays beside the shared menu, with on-screen buttons on one side of the picture. **Gamepad side** under **Options** moves them. You can use the iDrive controller instead if you turn it on under **Controls**. **Save state** keeps your place.

<img src="screenshots/gba-controls.webp" width="49%" alt="The Controls page">

To add games:
1. Open the app once, so that it makes its folders.
2. Copy your `.gba` files to `data/gba/rom` in the app's folder on the head unit. This needs root access.
3. Make the files readable by every user (`chmod 644`), then open the app again and look under **Games**.

No commercial games are included. Only use games you have the right to use.

- Simple games run at full speed. Demanding ones, such as large role-playing games, can run slower, because the head unit's processor is the limit. The corner of the screen shows the speed, where 1.0x is full speed.
- A faster engine, on by default under Options, runs the game in a helper on a newer engine for a little more speed on demanding games, and falls back to the normal one by itself if it cannot start.
- There is no sound yet.
- Saving inside a game is lost when you close the app. Use **Save state** instead.
- USB controllers work only if the head unit shows them as a joystick. The one these apps were made for does not.
- The new menu has only been tested on a computer in this app.

</details>

## MTube

Needs **MTube service** as well.

- Signing in is optional. YouTube could stop MTube working or restrict an account used with it, so you use it at your own risk.
- The picture shows only while the car stands still. **Video in motion** is only for a passenger, on tracks and private land, never on a public road. It turns off at every start of the car.
- MTube downloads [yt-dlp](https://github.com/yt-dlp/yt-dlp) from its official GitHub page before the first video, and newer versions later. It checks the signature each time.

<details>
<summary>What MTube does, with screenshots</summary>

![The Home page with rows of videos](screenshots/mtube-home.webp)

An unofficial client for YouTube. It shows your Home page and subscriptions as rows of pictures. You can search, watch in full screen, save videos on the head unit and cast to it from the YouTube app on your phone.

<img src="screenshots/mtube-video.webp" width="49%" alt="A video with its controls and what plays next"> <img src="screenshots/mtube-casting.webp" width="49%" alt="The page that links a phone with a TV code">

- **Signing in** is optional. MTube shows a code, and you sign in on your phone, so your password is never typed in the car. For this, MTube uses the sign-in details of YouTube's own TV app, which it reads from YouTube while it runs. Search works without signing in.
- **Casting:** turn it on in Settings, under **Cast from your phone**, and link your phone once with the TV code. After that, pick MTube from the Cast button in the YouTube app. It does not cast other apps or the phone's screen.
- **Sound while driving** can be turned off, so that a video pauses when you drive off and carries on when you park.
- If a video has no sound, press **No sound?** in Settings while it plays.
- Videos use your data. A lower **Quality** uses less.
- MTube pauses when the car's battery falls below 65%.
- Playing videos, signing in and casting have worked in one car with an earlier version. This version, its yt-dlp download, the picture hiding while driving and Video in motion have only been tested on a computer.
- YouTube changes often, so MTube can stop working until it or yt-dlp is updated.
- It has its own menu, not the one the other apps share, and its options are under **Settings**.

</details>

## Performance

**Use it only where it is legal and safe,** such as a closed track, and never watch the screen while driving.

<details>
<summary>What Performance does, with screenshots</summary>

![A finished run](screenshots/performance-timer.webp)

- **Timer:** 0 to 60 mph, 0 to 100 km/h, 0 to 100 mph and the quarter mile from one run. Stop, then pull away, and the clock starts by itself.
- **G-Force:** a live plot, with the highest value in each direction. It reads zero while the car stands still.
- **Braking:** distance and time from 60 mph and 100 km/h to a stop. It starts when you brake hard.
- **Dyno:** estimated power and torque from one full-throttle pull in 2nd, 3rd or 4th gear, at the wheels or the engine, compared with your last run.

<img src="screenshots/performance-g-force.webp" width="49%" alt="G-forces"> <img src="screenshots/performance-braking.webp" width="49%" alt="A stop from 60 mph">
<img src="screenshots/performance-dyno.webp" width="49%" alt="The dyno, compared with the last run">

- The timer and G-Force have worked on a drive. Braking and the dyno have not been tried in a car yet.
- The new menu has worked in one parked car.
- Accuracy depends on how often the car sends its speed, and has not been checked against other equipment.
- The dyno works from acceleration, revs and the car weight you choose. Air drag, tyre losses and air pressure (1,013 hPa) are assumed, and "at the engine" adds 15% for the gearbox and drive. Temperature comes from the car, and you can choose DIN or SAE correction.
- Slopes and wind change the results, and a slope of 5% adds about 0.05 g in G-Force. Hold a steady speed for a few seconds before a dyno pull, so the app can allow for the slope.
- Braking distances are always in metres.

</details>

## Phone Mirror

Needs **Phone Mirror service** as well. It shows the picture only, without sound, and only while the car stands still.

- **This version has only been tested on a computer.** An earlier one showed the picture in one car.
- To receive the picture it uses playfair, a library that copies Apple's FairPlay handshake. UxPlay, the project it comes from, says its legal status is unclear.

<details>
<summary>What Phone Mirror does, with screenshots</summary>

![The start page, which says how to connect an iPhone](screenshots/phone-mirror-start.webp)

Shows your iPhone's whole screen in the car, with the phone's own **Screen Mirroring** button.

1. Connect the iPhone to the car's Wi-Fi.
2. Open Phone Mirror in the car.
3. On the iPhone, open Control Centre, tap **Screen Mirroring** and choose your car's Bluetooth name.
4. The first time, type the code that the car shows.

<img src="screenshots/phone-mirror-upright.webp" width="49%" alt="A phone held upright, with a test pattern as its picture"> <img src="screenshots/phone-mirror-sideways.webp" width="49%" alt="A phone held sideways, with a test pattern as its picture">

- While the phone mirrors, its videos and games are silent, in the car too.
- The picture is hidden when you drive and returns when you park.
- You use the phone on the phone. The car's screen cannot control it.
- A phone held upright is a narrow strip. Sideways it fills about two thirds, and **Picture size** makes it larger by cutting the top and bottom.
- Everything on the phone shows in the car, messages too. Protected video, such as Netflix and Apple TV, stays black.
- **Phones** lists the phones that can connect without a code, up to ten. Press one to remove it.
- Mirroring stops about a minute after you leave the app. Turn off **Stop when I leave the app** under **Options** to keep a connected phone connected.
- It has its own licence, the GPL. See [Licence](#licence).

</details>

## Pong

Works only in Park, unless you turn on **Video in motion** under **Options**. **Do that only when a passenger is playing.** The game then keeps running while the car moves, on a screen the driver can see. That is distracting, and in many countries it is illegal for the driver to use or watch it.

<details>
<summary>What Pong does, with screenshots</summary>

![A rally against the car](screenshots/pong-game.webp)

Play against the car, or driver against passenger with one on the controller and the other on the touchscreen. Turn the controller to move your bat and press it to serve. To pause, push it toward the menu buttons or tap one.

There are three levels, and you can change the bat's speed, size and direction. Your top score is your biggest win against the car. Two player games do not count.

<img src="screenshots/pong-scores.webp" width="49%" alt="The Scores page">

- If the car does not send its gear, only the speed is checked.
- The game, the menu and **Menu side** have worked in one parked car. The game has not been tried while the car moves.
- It needs the Store's controller gate (`mgu-inputgate`). Without it the car reacts to the controller too, and a push to the left can close the app.
- There is no sound.

</details>

## Seats

Needs IterioDev Comfort. **This app moves motors.** Try it parked, with nobody and nothing behind or in front of the seat, and keep a hand near the seat's own switches.

<details>
<summary>What Seats does, with screenshots</summary>

![The driver seat moving forward while its arrow is held](screenshots/seats-moving.webp)

Hold an arrow to move the backrest, the height, the front of the seat or the whole seat. It stops when you let go. With the iDrive controller, turn to go round the arrows and buttons. Each press on an arrow moves the seat one short step.

Each seat has three memories, M1 to M3. **Easy exit** moves the seat to a position for getting out when its door opens, and back afterwards. **Make room** moves the passenger seat out of the way and back.

- Holding an arrow, M1, **Make room**, **Move back** and **Easy exit** have worked in one parked car.
- The menu has worked in one parked car.
- The app moves seats only while the car stands still. If the car stops sending its speed, the last speed must have been 0 and Comfort must say that the car is parked.
- A held arrow stops after 10 seconds, or within about a second if the app closes or loses contact with Comfort. If the seat refuses to move, the app tries three more times, then stops and says so.
- Going to a saved position can take a few seconds to start, and the button says **Stop** until it is done. If the seat refuses or stops early, the app tries again by itself. It stops when you press **Stop** or an arrow, the car moves or you leave the app. If the app crashes at that moment, Comfort finishes the move.
- Save a position before you use it: press **Save**, then M1, M2, M3 or **Easy exit**. That replaces the one saved before. A button with nothing saved is grey and says so when you press it.
- Comfort drives the motors and keeps the memories. IterioDev's own Seats app shows the same ones.
- Easy exit is Comfort's feature, so it keeps working while this app is closed, until you turn it off under **Options**.
- A seat without position sensors can move, but has no memories, easy exit or **Make room**. A seat that does not answer cannot be moved.

</details>

## UI Elements

Optional, and has no screen of its own. **It runs as root,** because iDrive's folder is closed to everything else.

<details>
<summary>What UI Elements does</summary>

iDrive keeps the icons and background of its menus where apps cannot read them. UI Elements copies them to a folder that apps can read, so that the menus of these apps match the rest of iDrive.

It runs once at each start of the head unit, so restart after you install it. Removing it in the Store also removes the copies.

- It gives up root's other special rights, never changes iDrive's files, has no internet and takes no commands from apps. [Its code](apps/ui-elements-d/copy.js) is one short file.
- It copies the menu icons, the large app icons and six small sets of menu parts, such as the background lines and the tick, to `/var/opt/ui-elements`. That takes at most 64 MB. Any app on the head unit can read them there.
- The pictures come from your own head unit. None are in this repository or in the package.
- If it does not find iDrive 8's pictures where it expects them, it copies nothing, and the apps keep their own drawings.
- An earlier version copied everything in one car, and Vitals showed the icons and background. This version has only been tested on a computer. Other cars and software versions have not been tried.

</details>

## Vitals

It only reads from the car and changes nothing.

<details>
<summary>What Vitals does, with screenshots</summary>

![The Engine page](screenshots/vitals-engine.webp)

- **Engine:** oil and coolant temperature, boost, revs, 12 V battery charge and outside temperature. Tap one to see its last minute.
- **Warm-up:** how far the oil and coolant have to go, and a rev limit to keep to until then. It is only a reminder and does not hold the engine back.
- **Tyres:** pressure, target and temperature, with a warning when a tyre is well under its target.
- **Trips:** distance, time, average speed, fuel and cost for the last trip, today, 7 days and 30 days.

It can also show a message when the engine is warm or too hot, but only while Vitals is on the screen.

<img src="screenshots/vitals-warm-up.webp" width="49%" alt="The Warm-up page"> <img src="screenshots/vitals-tyres.webp" width="49%" alt="The Tyres page, with one low tyre">
<img src="screenshots/vitals-trips.webp" width="49%" alt="The Trips page">

- The parked values matched BMW's own in one car, and trip distance and boost looked right on a drive. Fuel used and cost have not been checked yet.
- The menu works in one car, on either side, by touch and with the controller.
- A value the car does not send shows as `--`.
- Fuel used, consumption and cost stay empty until you have used about 12 litres, because the app first has to work out the car's fuel counter from the tank level. If the car does not send that counter, only trips that use 8 litres or more get a figure.
- Trips are counted while the app is closed too. A stop of up to ten minutes is part of the same trip.

</details>

## Privacy

The apps send anonymous usage numbers and their own errors to the maker, to show what people use and what needs fixing. This is on from the start. To stop it, turn off **Share reports** in each app, under **Options** (**Settings** in MTube).

**What is sent**
- Once a day: the app and its version, whether it was opened, whether this is its first report ever or this month, iDrive 7 or 8, the car's model code (such as G20), and the year and week of the head unit's software.
- After a day of use: which of the app's own pages were opened, and roughly for how long.
- When the app fails: the error and the last lines of the app's own log. These can hold a value the app was working with, such as a temperature.

From 1 January 2027, the service also counts the country of the internet connection, as a daily total for each app. It sees your network address, as any website does, but keeps only a scrambled form of it, for at most three days.

**What is not sent:** your name, the VIN, your position, your car's fault codes, your results, your games, or what you watch in MTube. Nothing in a report says which car it came from.

**Where it goes:** to the maker's service on Cloudflare, and a private list on GitHub. Full error texts are deleted after about ten weeks, except each app's latest crash, which stays until a newer one. The totals and a copy of each error with unusual words blanked out have no end date. Nothing is sold or used for adverts.

MTube also connects to YouTube, SponsorBlock and GitHub, whether **Share reports** is on or off. Phone Mirror's picture goes straight from the phone to the car and is not kept.

[Privacy in detail](PRIVACY.md) covers all of this in full, and lists what each app reads from the car and keeps on the head unit.

## Licence

The code is under the [MIT licence](LICENSE), except [MTube](apps/mtube/LICENSE) and [Phone Mirror](apps/phone_mirror/LICENSE), which are under the GPL. [Licences and credits](CREDITS.md) lists what others made and the terms for it.
