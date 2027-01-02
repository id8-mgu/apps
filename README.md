# Car apps for iDrive 8

Free apps for BMW M cars with an iDrive 8 head unit and the [MGU Store](https://github.com/robertnisipeanu/mgu-store).

| | App | What it does |
|---|---|---|
| <img src="icons/cabin_lights.png" width="56" alt=""> | [Cabin Lighting](#cabin-lighting) | Customise your ambient lighting |
| <img src="icons/fault_scanner.png" width="56" alt=""> | [Fault Scanner](#fault-scanner) | Read and clear your car's fault codes |
| <img src="icons/gba.png" width="56" alt=""> | [GBA](#gba) | Play Game Boy Advance games while parked |
| <img src="icons/mtube.png" width="56" alt=""> | [MTube](#mtube) | Watch YouTube in the car, and cast from your phone |
| <img src="icons/performance.png" width="56" alt=""> | [Performance](#performance) | Time your car and see its g-forces and power |
| <img src="icons/phone_mirror.png" width="56" alt=""> | [Phone Mirror](#phone-mirror) | See your iPhone's screen in the car while parked |
| <img src="icons/pong.png" width="56" alt=""> | [Pong](#pong) | Play Pong with the iDrive controller |
| <img src="icons/seats.png" width="56" alt=""> | [Seats](#seats) | Move the front seats from the screen |
| <img src="icons/vitals.png" width="56" alt=""> | [Vitals](#vitals) | Keep an eye on your engine, tyres and trips |

The apps are not made or approved by BMW, MTube is not made or approved by YouTube or Google, and Phone Mirror is not made or approved by Apple. They are made for a BMW M2 (G87) and have not been tried in other cars. Use them at your own risk.

The values in the screenshots are examples.

## Installation

You need:
- a BMW with iDrive 8
- the [MGU Store](https://github.com/robertnisipeanu/mgu-store#install) on the head unit, which needs root access
- internet in the car
- IterioDev Comfort, from [IterioDev/car-apps](https://github.com/IterioDev/car-apps), for Cabin Lighting and Seats

With the car parked:
1. In the Store, go to **Sources**, then **Add source**.
2. Type `id8-mgu/apps` and choose **Releases**. No key is needed.
3. Pick an app and press **Install**.
4. Restart the head unit. New apps appear after a restart.

The Store shows new versions, and you press **Update all** to install them. To remove an app, use the Store's **Installed** page.

All the apps except MTube also install [UI Elements](apps/ui-elements-d), a tool that runs at each start with full access to the head unit.

The apps send anonymous usage numbers and their own errors unless you turn off **Share reports**. See [Privacy](#privacy).

The apps share one menu that works like iDrive's own, by touch or with the controller. Tap the main view to hide or show the list, and use **Menu side** under **Options** to move the menu to the right. MTube has its own menu.

## Cabin Lighting

Customise your ambient lighting.

- Set the colour and brightness of each light, by tapping it in a picture of your car's cabin
- Choose a ready-made look or save your own, with a different one for each drive mode
- Let the lights react to the car, such as its revs, doors or indicators

Needs IterioDev Comfort. Turn off Comfort's own light colours, or both apps will change the lights.

<details>
<summary>More about Cabin Lighting</summary>

![The His & Hers look, with pink on the passenger side and blue on the driver side](screenshots/cabin-lighting-looks.webp)

**Your car:** the app suggests the car it is in the first time you open it, and **Options** changes it later. There are pictures for the M2, 2 Series Coupe, M3, M4, 3 Series, 4 Series, i4, X5 and X6. Any other car gets a plain list of its lights. The app only uses lights that your car says it has.

<img src="screenshots/cabin-lighting-car.webp" width="49%" alt="Choosing the M3 and M4 from the list of cars"> <img src="screenshots/cabin-lighting-hidden.webp" width="49%" alt="The whole cabin with the list hidden">

**Colour:** tap a light, or pick a group such as the footwells, and set its colour, strength and brightness. You can copy the colour from another light. The lights can stay steady, breathe, fade, wave or run through a rainbow, at the speed you choose.

**Looks:** M colours, Stealth, Midnight and His & Hers are ready-made. Anything you set can be saved as a look of your own. Under **Drive Modes** each mode can have its own look, and the lights change when you switch.

**Reactive:** the lights can follow warm-up, revs, the redline, boost and Sport, and respond to indicators, open doors and heated seats. Each one is off until you turn it on.

**Options:** make your own welcome scene for when you unlock the car, and a goodbye scene for when you switch it off. For each you pick the order of the lights, the speed and, if you like, one colour that all lights show first. There are also white footwells when a door opens, dimming at night, and lights off by day.

<img src="screenshots/cabin-lighting-colour.webp" width="49%" alt="The Colour page"> <img src="screenshots/cabin-lighting-reactive.webp" width="49%" alt="The Reactive page">
<img src="screenshots/cabin-lighting-goodbye.webp" width="49%" alt="A goodbye scene, with the lights white before they go out">

- So far it has only run in an M2. The lights of the other cars come from lists and photos of those cars.
- It can't change the lights in newer models that Comfort doesn't let other apps control, such as the iX and the X1. The app says so if yours is one.
- The roof lights stay as the car sets them.
- The M panels in the doors keep BMW's own light until you pick a colour for them or choose a look. The ready-made looks light them white, except Stealth, which turns them off. Effects and Reactive leave them alone.
- With the controller, choose **One light** under **Light** and turn to move from light to light.
- After a goodbye the lights stay out until you switch the car on, unlock it again or use the app. If you lock the car before the scene ends, the lights go back to the car at once.
- If the app stops, the car's own lighting comes back within about a minute.

</details>

## Fault Scanner

Read and clear your car's fault codes.

- Scan every control unit and see which faults are active now
- See which codes are new or gone since the last scan
- Read what a code means and what to do about it
- See Check Control messages and what service is due

**Do the first scan while parked.** The app opens its own diagnostic connection, also when IterioDev Comfort is running, and Comfort's notes mention a head unit that restarted with two open. If yours restarts, stop using the app.

<details>
<summary>More about Fault Scanner</summary>

![Fault codes found by a scan](screenshots/fault-scanner-codes.webp)

**Faults:** a scan asks every control unit for its codes and lists them by unit, with the active ones in yellow. Each code has its own page with its state, what to do and the values the unit stored with it. More than 5,000 codes are explained in plain words, by subject, such as those for the engine, gearbox, brakes, steering, airbags, lights and battery. For any other code, the app says what its control unit looks after.

**Past scans:** the app keeps your last 30 scans on the head unit. Codes are marked as new, back or gone. A control unit that did not answer is listed as such, and its codes do not count as gone. **Delete saved scans** is under **Options**.

**Clearing:** you clear one control unit at a time. The app asks first, then reads the unit again to show what came back.

**Check Control and Service:** the messages the instrument cluster is showing, and how much is left on each service item.

<img src="screenshots/fault-scanner-detail.webp" width="49%" alt="One fault code"> <img src="screenshots/fault-scanner-service.webp" width="49%" alt="Service items">

- Clearing needs the car standing still, the engine off and the ignition on. Some units, such as the engine and brakes, may refuse. A code comes back if the fault is still there.
- The same number can mean something else in another type of control unit. The app checks the type and says so when it is not sure.
- Stored values are shown as the control unit sends them, not as a mileage or a speed.
- It does not replace a workshop. If a warning light is on, have the car checked.
- Scanning while parked, Check Control and Service have worked in one car. Clearing, scanning while driving, comparing scans and the newer way to read stored values have not been tried in a car.

</details>

## GBA

Play Game Boy Advance games while parked.

- Play with on-screen buttons or the iDrive controller
- Start with the built-in Snake game, add your own, or download from a GitHub repo you choose
- Three save slots, and the app remembers where you left off

The game pauses when the car moves, so please leave **Parked only** on.

<details>
<summary>More about GBA</summary>

![The built-in Snake game, playing beside the shared menu, with the on-screen buttons](screenshots/gba-play.webp)

The game plays beside the menu, with on-screen buttons on one side of the picture. **Gamepad side** under **Options** moves them. To play with the iDrive controller, turn it on under **Controls**.

Under **Games**, **Save slot** chooses one of three slots, and **Save to slot** / **Load slot** use it. Apart from those, the app remembers where you left off on its own and brings it back when you reopen.

<img src="screenshots/gba-controls.webp" width="49%" alt="The Controls page">

Two ways to add games:

**Copy them to the head unit**
1. Open the app once, so that it makes its folders.
2. Copy your `.gba` files to `data/gba/rom` in the app's folder on the head unit. This needs root access.
3. Make the files readable by every user (`chmod 644`), then open the app again and look under **Games**.

**Download from a GitHub repo you choose**
1. Under **Games**, **Add a games source**, and type a public GitHub repo, like `owner/repo`.
2. **Browse** it, then tap a game to download it into your games.

The app downloads only `.gba`/`.agb` files, from public GitHub over HTTPS, and never runs anything except in the emulator. The repo address stays on the head unit. No games source is set to begin with.

No commercial games are included, and none is suggested. Only use games you have the right to use, such as homebrew or games you own.

- Simple games run at full speed. Demanding ones, such as large role-playing games, can run slower. The corner of the screen shows the speed, where 1.0x is full speed.
- **Options** has a faster engine, on by default. If it cannot start, the app uses the normal one.
- There is no sound yet.
- USB controllers work only if the head unit shows them as a joystick. The one these apps were made for does not.

</details>

## MTube

Watch YouTube in the car.

- Browse your Home page and subscriptions, or search
- Cast from the YouTube app on your phone
- Save videos on the head unit

Before you install it:
- Signing in is optional. YouTube could stop MTube working or restrict an account used with it, so you use it at your own risk.
- The picture hides while the car moves. **Video in motion** in Settings keeps it on for passengers, until the next start of the car.
- MTube downloads [yt-dlp](https://github.com/yt-dlp/yt-dlp) from its official GitHub page before the first video, and newer versions later. It checks the signature each time.

<details>
<summary>More about MTube</summary>

![The Home page with rows of videos](screenshots/mtube-home.webp)

**Watching:** Home and your subscriptions show as rows of pictures. Videos play in full screen and carry on from where you left them. Sponsor parts can be skipped. **Quality** sets how much data they use.

**Signing in:** MTube shows a code and you sign in on your phone, so your password is never typed in the car. For this, MTube uses the sign-in details of YouTube's own TV app, which it reads from YouTube while it runs. Search works without signing in.

**Casting:** turn on **Cast from your phone** in Settings and link your phone once with the TV code. Then pick MTube from the Cast button in the YouTube app. It does not cast other apps or the phone's screen.

**While driving:** the sound carries on without the picture. You can turn that off, so that a video pauses when you drive off and carries on when you park.

<img src="screenshots/mtube-video.webp" width="49%" alt="A video with its controls and what plays next"> <img src="screenshots/mtube-casting.webp" width="49%" alt="The page that links a phone with a TV code">

- If a video has no sound, press **No sound?** in Settings while it plays.
- MTube pauses when the car's battery falls below 65%.
- YouTube changes often, so MTube can stop working until it or yt-dlp is updated.
- Playing videos, signing in and casting have worked in one car with an earlier version. This version has not been tried in a car yet.

</details>

## Performance

Time your car and see its g-forces and power.

- Time 0 to 60 mph, 0 to 100 km/h, 0 to 100 mph, the quarter mile, 30 to 70 mph and 60 to 130 mph
- Look back at every run, listed by day
- See g-forces live and measure braking distances
- Estimate power and torque with a dyno run

**Use it only where it is legal and safe,** such as a closed track, and never watch the screen while driving.

<details>
<summary>More about Performance</summary>

![A finished run](screenshots/performance-timer.webp)

**Timer:** stop the car, then pull away. The clock starts by itself, and one run gives you every time from a standstill. For 30 to 70 mph or 60 to 130 mph, pick one before you set off: the clock starts as you pass the lower speed. A run ends if you lift off or hold one speed.

**Results:** your latest runs under their day, with everything each one measured. Your best times are always kept.

**G-Force:** a live plot that keeps the highest value in each direction. It reads zero while the car stands still.

**Braking:** the distance and time from 60 mph and 100 km/h to a stop. It starts when you brake hard.

**Dyno:** a power and torque curve from one full-throttle pull in 2nd, 3rd or 4th gear, at the wheels or the engine, next to your last run.

<img src="screenshots/performance-g-force.webp" width="49%" alt="G-forces"> <img src="screenshots/performance-braking.webp" width="49%" alt="A stop from 60 mph">
<img src="screenshots/performance-dyno.webp" width="49%" alt="The dyno, compared with the last run"> <img src="screenshots/performance-results.webp" width="49%" alt="Past runs, listed by day">

- Accuracy depends on how often the car sends its speed, and has not been checked against other equipment.
- The dyno is an estimate from acceleration, revs and the car weight you choose. Air drag, tyre losses and air pressure (1,013 hPa) are assumed, and "at the engine" adds 15% for the gearbox and drive. Temperature comes from the car, and you can choose DIN or SAE correction.
- Slopes and wind change the results. A slope of 5% adds about 0.05 g in G-Force. Hold a steady speed for a few seconds before a dyno pull, so the app can allow for the slope.
- Braking distances are always in metres.
- Times from a standstill and G-Force have worked on a drive. The 30 to 70 mph and 60 to 130 mph times, braking and the dyno have not been tried in a car.

</details>

## Phone Mirror

See your iPhone's screen in the car while parked.

- Connect with the iPhone's own **Screen Mirroring** button, with no app on the phone
- Hold the phone upright or sideways
- Connect again without a code

It shows the picture without sound, and hides it while you drive. **Video in motion** under **Options** keeps it on for passengers, until the next start of the car.

<details>
<summary>More about Phone Mirror</summary>

![The start page, which says how to connect an iPhone](screenshots/phone-mirror-start.webp)

1. Connect the iPhone to the car's Wi-Fi.
2. Open Phone Mirror in the car.
3. On the iPhone, open Control Centre, tap **Screen Mirroring** and choose your car's Bluetooth name.
4. The first time, type the code that the car shows.

A phone held upright shows as a narrow strip. Held sideways it fills about two thirds of the screen, and **Picture size** makes it larger by cutting the top and bottom. **Phones** lists the phones that can connect without a code, up to ten. Press one to remove it.

<img src="screenshots/phone-mirror-upright.webp" width="49%" alt="A phone held upright, with a test pattern as its picture"> <img src="screenshots/phone-mirror-sideways.webp" width="49%" alt="A phone held sideways, with a test pattern as its picture">

- You control the phone on the phone, not on the car's screen.
- While it mirrors, the phone's videos and games are silent, in the car too.
- Everything on the phone shows in the car, messages too. Protected video, such as Netflix and Apple TV, stays black.
- Mirroring stops about a minute after you leave the app. To keep the phone connected, turn off **Stop when I leave the app** under **Options**.

</details>

## Pong

Play Pong with the iDrive controller.

- Play against the car, or driver against passenger
- Choose from three levels, and set the bat's speed and size
- Keep your top score

It runs in Park. **Video in motion** under **Options** lets passengers play while the car moves.

<details>
<summary>More about Pong</summary>

![A rally against the car](screenshots/pong-game.webp)

Turn the controller to move your bat and press it to serve. To pause, push it toward the menu buttons or tap one. With two players, one has the controller and the other the touchscreen.

You can change the bat's speed, its size and which way it moves. Your top score is your biggest win against the car. Two player games do not count.

<img src="screenshots/pong-scores.webp" width="49%" alt="The Scores page">

- If the car does not send its gear, only the speed is checked.
- It needs the Store's controller gate (`mgu-inputgate`). Without it the car reacts to the controller too, and a push to the left can close the app.
- There is no sound.
- The game has worked in one parked car. It has not been tried while the car moves.

</details>

## Seats

Move the front seats from the screen.

- Hold an arrow to move the backrest, the height, the front of the seat or the whole seat
- Save three positions for each seat
- Move a seat back by itself when its door opens, to make getting out easier

Needs IterioDev Comfort.

<details>
<summary>More about Seats</summary>

![The driver seat moving forward while its arrow is held](screenshots/seats-moving.webp)

**Moving a seat:** hold an arrow, and the seat stops when you let go. With the iDrive controller, turn to go round the arrows and buttons. Each press on an arrow moves the seat one short step.

**Memories:** press **Save**, then M1, M2, M3 or **Easy exit**. That replaces the position saved there before. A button with nothing saved is grey.

**Easy exit:** the seat goes to the position you saved when its door opens, and comes back afterwards.

**Make room:** moves the passenger seat out of the way, and **Move back** returns it.

- Seats move only while the car stands still. If the car stops sending its speed, the last speed must have been 0 and Comfort must say that the car is parked.
- A held arrow stops after 10 seconds, or within about a second if the app closes or loses contact with Comfort. If the seat refuses to move, the app tries three more times, then stops and says so.
- Going to a saved position can take a few seconds to start, and the app tries again if the seat stops early. It ends when you press **Stop** or an arrow, the car moves or you leave the app. If the app crashes at that moment, Comfort finishes the move.
- Comfort drives the motors and keeps the memories, so IterioDev's own Seats app shows the same ones.
- Easy exit is Comfort's feature. It keeps working while this app is closed, until you turn it off under **Options**.
- A seat without position sensors can move, but has no memories, **Easy exit** or **Make room**. A seat that does not answer cannot be moved.
- Moving, M1, **Make room**, **Move back** and **Easy exit** have worked in one parked car.

</details>

## Vitals

Keep an eye on your engine, tyres and trips.

- See temperatures, boost, revs and battery charge live
- Know when the engine is warm
- Check tyre pressures, and what each trip used and cost

It only reads from the car and changes nothing.

<details>
<summary>More about Vitals</summary>

![The Engine page](screenshots/vitals-engine.webp)

**Engine:** oil and coolant temperature, boost, revs, 12 V battery charge and outside temperature. Tap one to see its last minute.

**Warm-up:** how far the oil and coolant have to go, and a rev limit to keep to until then. The limit is a reminder and does not hold the engine back. While Vitals is on the screen, it can also show a message when the engine is warm or too hot.

**Tyres:** the pressure, target and temperature of each tyre, with a warning when one is well under its target.

**Trips:** distance, time, average speed, fuel and cost for the last trip, today, 7 days and 30 days, and a trip counter that runs until you reset it. **Past drives** lists your last 100 drives, each with the same figures.

<img src="screenshots/vitals-warm-up.webp" width="49%" alt="The Warm-up page"> <img src="screenshots/vitals-tyres.webp" width="49%" alt="The Tyres page, with one low tyre">
<img src="screenshots/vitals-trips.webp" width="49%" alt="The Trips page with the trip counter"> <img src="screenshots/vitals-drives.webp" width="49%" alt="A past drive, picked from the list">

- Trips are counted while the app is closed too. A stop of up to ten minutes is part of the same trip.
- **Reset trips** clears the past drives and the other figures, but not the trip counter, which has its own reset.
- Fuel figures stay empty until you have used about 12 litres, because the app first has to work out the car's fuel counter from the tank level. If the car does not send that counter, only trips that use 8 litres or more get a figure.
- A value the car does not send shows as `--`.
- The parked values matched BMW's own in one car, and trip distance and boost looked right on a drive. Fuel used, cost, the trip counter and past drives have not been checked in a car.

</details>

## Privacy

The apps send anonymous usage numbers and their own errors. They are used to count how the apps are used and to fix what goes wrong. This is on from the start. To stop it, turn off **Share reports** in each app, under **Options** (**Settings** in MTube).

**What is sent**
- Once a day: the app and its version, whether it was opened, whether this is its first report ever or this month, iDrive 7 or 8, the car's model code (such as G20), the year and week of the head unit's software, and the country of the internet connection.
- After a day of use: which of the app's own pages were opened, and roughly for how long.
- When the app fails: the error and the last lines of the app's own log. These can hold a value the app was working with, such as a temperature.

**What is not sent:** your name, the VIN, your position, your car's fault codes, your results, your games, or what you watch in MTube. Nothing in a report says which car it came from, and nothing is sold or used for adverts.

MTube also connects to YouTube, SponsorBlock and GitHub, whether **Share reports** is on or off. Phone Mirror's picture goes straight from the phone to the car and is not kept.

[Privacy in detail](PRIVACY.md) says how long reports are kept, and what each app reads from the car and keeps on the head unit.

## Licence

You can use, change and share the code. Most of it is under the [MIT licence](LICENSE). [MTube](apps/mtube/LICENSE) and [Phone Mirror](apps/phone_mirror/LICENSE) are under the GPL, so if you share a changed version, share its code too. Work by others is listed in the [credits](CREDITS.md).
