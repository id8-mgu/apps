# Car apps for iDrive 8

Free apps for BMW M cars with an iDrive 8 head unit and the [MGU Store](https://github.com/robertnisipeanu/mgu-store).

| | App | What it does |
|---|---|---|
| <img src="icons/cabin_lights.png" width="56" alt=""> | [Cabin lighting](#cabin-lighting) | Sets the colour of each cabin light, apart from the roof |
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

The screenshots were made on a computer, so the values in them are examples.

## Installation

You need:
- a BMW with iDrive 8 (not 7 or 8.5)
- the [MGU Store](https://github.com/robertnisipeanu/mgu-store#install) on the head unit, which needs root access
- internet in the car
- IterioDev Comfort, from [IterioDev/car-apps](https://github.com/IterioDev/car-apps), for Cabin lighting and Seats

With the car parked:
1. In the Store, go to **Sources**, then **Add source**.
2. Type `id8-mgu/apps` and choose **Releases**. No key is needed.
3. Pick an app and press **Install**. MTube also needs **MTube service**, and Phone Mirror needs **Phone Mirror service**. **UI Elements** is optional and works for all the apps with the shared menu.
4. Restart the head unit. New apps appear after a restart.

The Store shows new versions, and you press **Update all** to install them. To remove an app, use the Store's **Installed** page.

All the apps except UI Elements send anonymous usage numbers and their own errors to the maker unless you turn off **Share reports** under **Options** (**Settings** in MTube). [Privacy](#privacy) says exactly what is sent.

All the apps with a screen, except MTube, share one menu, which looks and works like iDrive 8's own. It is on the left. Tap the main view to hide the list, and tap again to bring it back. The iDrive controller works too: turn and press to choose, push toward the menu buttons to reach them, and push the other way to hide the list. **Menu side** under **Options** moves the menu to the right. The apps draw their own menu icons and background, or show iDrive's own if [UI Elements](#ui-elements) is installed.

## Cabin lighting

![The His & Hers look, with pink on the passenger side and blue on the driver side](screenshots/cabin-lighting-looks.webp)

Tap a light in the picture, or pick a group under **Light**, then set its colour, strength and brightness. Lights can stay steady, breathe, fade, wave or run through a rainbow. There are four ready-made looks, you can save your own, and each drive mode can have a different one.

The Reactive page makes the lights respond to things like revs, warm-up, boost, indicators, open doors and heated seats. All of that is off until you turn it on. Options has a welcome sweep, white footwells when a door opens, and dimming at night or off by day.

<img src="screenshots/cabin-lighting-colour.webp" width="49%" alt="The Colour page"> <img src="screenshots/cabin-lighting-reactive.webp" width="49%" alt="The Reactive page">
<img src="screenshots/cabin-lighting-closer.webp" width="49%" alt="The cabin closer up, with the list hidden">

- It needs IterioDev Comfort. Turn off Comfort's own light colours, or the two apps will change the same lights.
- If the app stops, the car's own lighting comes back within about a minute.
- The M panels in the doors keep BMW's own light until you pick a colour for them or choose a look. The ready-made looks light them white, except Stealth, which turns them off. Effects and Reactive do not change them.
- Tap the picture beside the lights to hide the list and see the cabin closer up. Tap a light there to open its colours. The closer view has only been tested on a computer.
- One light alone can only be picked by touch. With the controller you pick a group, such as the footwells.

## Fault Scanner

![Fault codes found by a scan](screenshots/fault-scanner-codes.webp)

Scans every control unit that answers and lists its fault codes, with the active ones in yellow. Each code has a page with its state and the values stored with it. About 300 codes are explained in our own words, such as those for mirrors, lights, wipers, the battery, parking sensors, audio and the front camera. Any other code says what its control unit looks after, whether the fault is there now and what to do. The same number can mean something else in another type of control unit, so the app asks each unit with codes for its type, and says so when it is not sure.

You can clear codes one control unit at a time. The app asks first, then reads the unit again to show what came back. It also shows the instrument cluster's Check Control messages and what service is due.

<img src="screenshots/fault-scanner-detail.webp" width="49%" alt="One fault code"> <img src="screenshots/fault-scanner-service.webp" width="49%" alt="Service items">

- **Do the first scan while parked.** The app opens its own diagnostic connection, even when IterioDev Comfort is running. Comfort's notes mention a head unit that restarted with a second connection open. If yours restarts, stop using the app.
- Scanning while parked, Check Control, Service and the menu have worked in one car. Clearing codes, scanning while driving and the newer way to read stored values have not been tried in a car.
- Clearing needs the car standing still, the engine off and the ignition on. Some units, such as the engine and brakes, may refuse. A code comes back if the fault is still there.
- Stored values are shown as the control unit sends them, not as a mileage or a speed.
- It does not replace a workshop. If a warning light is on, have the car checked.

## GBA

![The built-in Snake game, playing beside the shared menu, with the on-screen buttons](screenshots/gba-play.webp)

A Game Boy Advance emulator. The game plays beside the shared menu, with on-screen buttons on one side of the picture. **Gamepad side** under **Options** moves them. You can use the iDrive controller instead if you turn it on under **Controls**. A small Snake game is built in, and you can add your own games. **Save state** keeps your place.

The game pauses when the car moves. Please leave **Parked only** on.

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

## MTube

![The Home page with rows of videos](screenshots/mtube-home.webp)

An unofficial client for YouTube. It shows your Home page and subscriptions as rows of pictures. You can search, watch in full screen, save videos on the head unit and cast to it from the YouTube app on your phone.

<img src="screenshots/mtube-video.webp" width="49%" alt="A video with its controls and what plays next"> <img src="screenshots/mtube-casting.webp" width="49%" alt="The page that links a phone with a TV code">

Read this first:
- **YouTube's terms:** MTube fetches videos itself and does not use YouTube's own player, which YouTube's terms do not allow. YouTube could block it or act on an account that signs in. That is your own decision and risk.
- **Watching while driving:** the picture shows only while the car stands still. **Video in motion** in Settings keeps it on. It is for tracks and private land, and for the passenger only. It is off after every start of the car and can be turned on only while parked. Never use it on a public road.
- **It downloads another program:** MTube needs [yt-dlp](https://github.com/yt-dlp/yt-dlp) to fetch videos. It is not in the package. MTube downloads the official release from GitHub (about 3 MB) before the first video, and newer ones later. It runs one only if it is signed with yt-dlp's own key.

Using it:
- **Signing in** is optional. MTube shows a code, and you sign in on your phone, so your password is never typed in the car. For this, MTube uses the sign-in details of YouTube's own TV app, which it reads from YouTube while it runs. Search works without signing in.
- **Casting:** turn it on in Settings, under **Cast from your phone**, and link your phone once with the TV code. After that, pick MTube from the Cast button in the YouTube app. It does not cast other apps or the phone's screen.
- **Sound while driving** can be turned off, so that a video pauses when you drive off and carries on when you park.
- If a video has no sound, press **No sound?** in Settings while it plays.
- Videos use your data. A lower **Quality** uses less.
- MTube pauses when the car's battery falls below 65%.
- Playing videos, signing in and casting have worked in one car with an earlier version. This version, its yt-dlp download, the picture hiding while driving and Video in motion have only been tested on a computer.
- YouTube changes often, so MTube can stop working until it or yt-dlp is updated.
- It has its own menu, not the one the other apps share, and its options are under **Settings**.

## Performance

![A finished run](screenshots/performance-timer.webp)

- **Timer:** 0 to 60 mph, 0 to 100 km/h, 0 to 100 mph and the quarter mile from one run. Stop, then pull away, and the clock starts by itself.
- **G-Force:** a live plot, with the highest value in each direction. It reads zero while the car stands still.
- **Braking:** distance and time from 60 mph and 100 km/h to a stop. It starts when you brake hard.
- **Dyno:** estimated power and torque from one full-throttle pull in 2nd, 3rd or 4th gear, at the wheels or the engine, compared with your last run.

<img src="screenshots/performance-g-force.webp" width="49%" alt="G-forces"> <img src="screenshots/performance-braking.webp" width="49%" alt="A stop from 60 mph">
<img src="screenshots/performance-dyno.webp" width="49%" alt="The dyno, compared with the last run">

- **Use it only where it is legal and safe,** such as a closed track, and never watch the screen while driving.
- The timer and G-Force have worked on a drive. Braking and the dyno have not been tried in a car yet.
- The new menu has worked in one parked car. A push of the controller to the left now closes the app only when nothing is further left, which has only been tested on a computer.
- Accuracy depends on how often the car sends its speed, and has not been checked against other equipment.
- The dyno works from acceleration, revs and the car weight you choose. Air drag, tyre losses and air pressure (1,013 hPa) are assumed, and "at the engine" adds 15% for the gearbox and drive. Temperature comes from the car, and you can choose DIN or SAE correction.
- Slopes and wind change the results, and a slope of 5% adds about 0.05 g in G-Force. Hold a steady speed for a few seconds before a dyno pull, so the app can allow for the slope.
- Braking distances are always in metres.

## Phone Mirror

![The start page, which says how to connect an iPhone](screenshots/phone-mirror-start.webp)

Shows your iPhone's whole screen in the car, with the phone's own **Screen Mirroring** button.

1. Connect the iPhone to the car's Wi-Fi.
2. Open Phone Mirror in the car.
3. On the iPhone, open Control Centre, tap **Screen Mirroring** and choose your car's Bluetooth name.
4. The first time, type the code that the car shows.

<img src="screenshots/phone-mirror-upright.webp" width="49%" alt="A phone held upright, with a test pattern as its picture"> <img src="screenshots/phone-mirror-sideways.webp" width="49%" alt="A phone held sideways, with a test pattern as its picture">

- **There is no sound.** While the phone mirrors, its videos and games are silent, in the car too.
- The picture shows only while the car stands still. When you drive it is hidden, and it returns when you park.
- You use the phone on the phone. The car's screen cannot control it.
- A phone held upright is a narrow strip. Sideways it fills about two thirds, and **Picture size** makes it larger by cutting the top and bottom.
- Everything on the phone shows in the car, messages too. Protected video, such as Netflix and Apple TV, stays black.
- **Phones** lists the phones that can connect without a code, up to ten. Press one to remove it.
- Mirroring stops about a minute after you leave the app. Turn off **Stop when I leave the app** under **Options** to keep a connected phone connected.
- **This version has only been tested on a computer.** An earlier one showed the picture in one car, without sound.
- To receive the picture it uses playfair, a library that copies Apple's FairPlay handshake. UxPlay, the project it comes from, says its legal status is unclear.
- It has its own licence, the GPL. See [Licence](#licence).

## Pong

![A rally against the car](screenshots/pong-game.webp)

Play against the car, or driver against passenger with one on the controller and the other on the touchscreen. Turn the controller to move your bat and press it to serve. To pause, push it toward the menu buttons or tap one.

There are three levels, and you can change the bat's speed, size and direction. Your top score is your biggest win against the car. Two player games do not count.

<img src="screenshots/pong-scores.webp" width="49%" alt="The Scores page">

- It works only in Park unless you turn on **Video in motion** under **Options**. If the car does not send its gear, only the speed is checked.
- **Turn Video in motion on only when a passenger is playing.** The game then keeps running while the car moves, on a screen the driver can see. That is distracting, and in many countries it is illegal for the driver to use or watch it.
- The game, the menu and **Menu side** have worked in one parked car. The game has not been tried while the car moves. A push to the left now closes the app only when nothing is further left, and never during a rally. That has only been tested on a computer.
- It needs the Store's controller gate (`mgu-inputgate`). Without it the car reacts to the controller too, and a push to the left can close the app.
- There is no sound.

## Seats

![The driver seat moving forward while its arrow is held](screenshots/seats-moving.webp)

Hold an arrow to move the backrest, the height, the front of the seat or the whole seat. It stops when you let go. With the iDrive controller, turn to go round the arrows and buttons. Each press on an arrow moves the seat one short step.

Each seat has three memories, M1 to M3. **Easy exit** moves the seat to a position for getting out when its door opens, and back afterwards. **Make room** moves the passenger seat out of the way and back.

- **This app moves motors.** Holding an arrow, M1, **Make room**, **Move back** and **Easy exit** have worked in one parked car. Try it parked, with nobody and nothing behind or in front of the seat, and keep a hand near the seat's own switches.
- The menu has worked in one parked car. Leaving the app by pushing the controller to the left has only been tested on a computer.
- The app moves seats only while the car stands still. If the car stops sending its speed, the last speed must have been 0 and Comfort must say that the car is parked.
- A held arrow stops after 10 seconds, or within about a second if the app closes or loses contact with Comfort. If the seat refuses to move, the app tries three more times, then stops and says so.
- Going to a saved position can take a few seconds to start, and the button says **Stop** until it is done. If the seat refuses or stops early, the app tries again by itself. It stops when you press **Stop** or an arrow, the car moves or you leave the app. If the app crashes at that moment, Comfort finishes the move.
- Save a position before you use it: press **Save**, then M1, M2, M3 or **Easy exit**. That replaces the one saved before. A button with nothing saved is grey and says so when you press it.
- It needs IterioDev Comfort, which drives the motors and keeps the memories. IterioDev's own Seats app shows the same ones.
- Easy exit is Comfort's feature, so it keeps working while this app is closed, until you turn it off under **Options**.
- A seat without position sensors can move, but has no memories, easy exit or **Make room**. A seat that does not answer cannot be moved.

## UI Elements

iDrive keeps the icons and background of its menus where apps cannot read them. UI Elements copies them to a folder that apps can read, so that the menus of these apps match the rest of iDrive. It has no screen of its own, and every app works without it.

It runs once at each start of the head unit, so restart after you install it. Removing it in the Store also removes the copies.

- **It runs as root,** because iDrive's folder is closed to everything else. It gives up root's other special rights, never changes iDrive's files, has no internet and takes no commands from apps. [Its code](apps/ui-elements-d/copy.js) is one short file.
- It copies the menu icons, the large app icons and six small sets of menu parts, such as the background lines and the tick, to `/var/opt/ui-elements`. That takes at most 64 MB. Any app on the head unit can read them there.
- The pictures come from your own head unit. None are in this repository or in the package.
- If it does not find iDrive 8's pictures where it expects them, it copies nothing, and the apps keep their own drawings.
- An earlier version copied everything in one car, and Vitals showed the icons and background. This version has only been tested on a computer. Other cars and software versions have not been tried.

## Vitals

![The Engine page](screenshots/vitals-engine.webp)

- **Engine:** oil and coolant temperature, boost, revs, 12 V battery charge and outside temperature. Tap one to see its last minute.
- **Warm-up:** how far the oil and coolant have to go, and a rev limit to keep to until then. It is only a reminder and does not hold the engine back.
- **Tyres:** pressure, target and temperature, with a warning when a tyre is well under its target.
- **Trips:** distance, time, average speed, fuel and cost for the last trip, today, 7 days and 30 days.

It can also show a message when the engine is warm or too hot, but only while Vitals is on the screen.

<img src="screenshots/vitals-warm-up.webp" width="49%" alt="The Warm-up page"> <img src="screenshots/vitals-tyres.webp" width="49%" alt="The Tyres page, with one low tyre">
<img src="screenshots/vitals-trips.webp" width="49%" alt="The Trips page">

- The parked values matched BMW's own in one car, and trip distance and boost looked right on a drive. Fuel used and cost have not been checked yet.
- The menu works in one car, on either side, by touch and with the controller. Closing the app with the controller has changed since, and that has only been tested on a computer.
- It only reads. A value the car does not send shows as `--`.
- Fuel used, consumption and cost stay empty until you have used about 12 litres, because the app first has to work out the car's fuel counter from the tank level. If the car does not send that counter, only trips that use 8 litres or more get a figure.
- Trips are counted while the app is closed too. A stop of up to ten minutes is part of the same trip.

## Tools

For people who write apps for iDrive 8. They are in [`kit-changes/`](kit-changes) and go on top of the [idrive7-apps kit](https://github.com/cauliflowermossgrape/idrive7-apps).

| Tool | What it does |
|---|---|
| [`menu.js`](kit-changes/menu.js) | The menu all these apps share, for touch and the iDrive controller |
| [`menu-demo/`](kit-changes/menu-demo) | An app that shows every part of the menu, with its tests |
| [`news.js`](kit-changes/news.js) | A "What's new" message, shown once after an update |
| [`errors.js`](kit-changes/errors.js) | Keeps an app's own errors, without the car's identity or position |
| [`reports.js`](kit-changes/reports.js) | Sends those errors and anonymous usage numbers, with a switch to turn it off. It sends to the maker's own service, so change the address before you use it |
| [`oemlook.js`](kit-changes/oemlook.js) and [`carfont.js`](kit-changes/carfont.js) | Draw with the car's own icons, copied by [UI Elements](#ui-elements), and its font. No BMW files are included |
| [`kit.patch`](kit-changes/kit.patch) | The changes the kit needs for iDrive 8 |

## Privacy

This section is the privacy policy. The apps have no adverts and do not track you. They have no accounts of their own. In MTube you can sign in to YouTube.

**The apps send anonymous usage numbers and their own errors to the maker.** UI Elements is the exception: it sends nothing and has no internet. For the others this is on from the start. To turn it off, open **Options** in each app (**Settings** in MTube) and switch off **Share reports**.

### What an app sends

- **Once a day:** the app's name and version, iDrive 7 or 8, whether the app was opened, and whether this is its first report ever and its first this month. After days without internet, it can also send the dates the app was used.
- **With that, about the car:** its model code, such as G20 for a 3 Series, and the year and week of the head unit's software, such as 23w07. Nothing else about the car or its equipment.
- **After a day the app was opened:** which of the app's own pages were opened, such as Options, and how long it was on the screen, as one of five steps from under 1 minute to over an hour. Never what you typed, chose or played.
- **When something in the app fails:** the error text, whether it was a crash, how often it happened, and up to 15 lines of the app's own log from just before it. The app takes out anything shaped like a VIN, a network address or an exact position first, and the service does it again.
- **A random number** for each day of use, its pages and time, and each error, so that one sent twice is counted once. It is never used again for anything else, so it does not link reports or say which car they came from.

These are errors in the app, not your car's fault codes. A report does not include your name, the VIN, an id of the car or the head unit, or your position. An error text or log line can hold a value the app was working with, such as a temperature. Your fault codes and the values stored with them, your performance results, your games' names and your save states are never sent. Neither is what you watch, search for, save or cast in MTube, or your YouTube account.

The model, software, pages and time are new. Each app starts sending them with its next update.

**Country:** from 1 January 2027 the service also counts which country the daily numbers come from, for every version of the apps. The app does not send it. Cloudflare works it out from the network address, so it is the country of the internet connection. Only the country is used, never a region, a town or a position.

The numbers show how many cars use each app, which versions, cars and countries to support, and which pages are worth improving. The errors are used to find and fix faults.

An app sends only while the Store's internet is on for it. What could not be sent waits on the head unit for the next connection: at most 62 days of use and 40 different errors for each app.

With **Share reports** off, nothing is sent, and what happened while it was off is not sent later.

### What is kept, and where

- The service runs on Cloudflare. It keeps daily and monthly totals, and one entry for each different fault. The full error text is deleted after about ten weeks, except that each app's latest crash stays until a newer one replaces it.
- Country, model, software, pages and time are each a separate daily total for an app, for example "Germany: 3". They are never stored with each other or with an error. While only a few cars use an app, such a total can describe a single car.
- It does not keep single usage reports. It keeps the random numbers in a scrambled form for about ten weeks, only to leave out repeats.
- Like any website, it sees your network address when the app connects. It does not store or log the address. It keeps a scrambled form of it for up to two days, only to limit how much one address can send.
- Faults and the daily totals are also kept, with no end date, in a private list on GitHub. Unusual words in the faults are blanked out there. Only the maker, and the tools the maker uses to fix the apps, can read it.
- GitHub counts how often each app is downloaded, and those counts are used too.
- None of this is sold or used for adverts.

**Phone Mirror:** the phone's picture goes straight from the phone to the head unit over their own Wi-Fi. It is not kept, and it is never sent to anyone. The reports never hold the picture, a phone's name, a code or the car's Bluetooth name. The service listens, and opens the head unit's firewall for the phone, only while the app is open, for up to a minute after, or while a phone you left connected is still mirroring. A new phone needs the code from the car's screen.

An app that is no longer listed here keeps working. It sends the reports described above, and what it has saved stays on the head unit, until you remove it. **Share reports** in its Options or Settings turns the sending off.

Because nothing in a report says which car it came from, a single report cannot be found or deleted afterwards. For questions, open an [issue](../../issues). Issues are public, so leave out anything private.

### What others receive from MTube

UI Elements connects to nothing, and the other apps only to the maker's service. MTube also connects to these, whether **Share reports** is on or off:

- **YouTube and Google** receive what any YouTube app sends them: what you search for and play, your network address and, if you sign in, your account. If you are signed in, MTube also tells YouTube which videos you watch and how far, for your history. With casting on, they also receive what is playing and where it is, so that your phone can show it.
- **SponsorBlock** (sponsor.ajay.app) is asked for the parts to skip, by a shortened code that many videos share and not by the video itself. It is asked for every video, also with **Skip sponsor parts** off.
- **GitHub** gives MTube yt-dlp the first time you use it, and is then asked about once a day for a newer one.

Like any website, SponsorBlock and GitHub also see your network address.

### What stays on the head unit

| App | Reads from the car | Keeps on the head unit |
|---|---|---|
| Cabin lighting | Interior lights, revs, oil temperature, torque, drive mode, indicators, doors, day or night, whether the car is awake, seat and steering wheel heating, the iDrive controller, and any menu pictures in `/var/opt/ui-elements` | Your colours, looks and options |
| Performance | Speed, acceleration, revs, gear, outside temperature, the iDrive controller, and any menu pictures in `/var/opt/ui-elements` | Your results with their date and time, the last two dyno runs, and your options |
| Phone Mirror | Speed, the car's own Bluetooth name (which can hold the last digits of the VIN, and which phones on the same Wi-Fi can see while the app is open), the iDrive controller, and any menu pictures in `/var/opt/ui-elements` | The names and keys of the phones that may connect, the receiver's own key, and your options |
| Pong | Speed and gear (to know if the car is in Park), the iDrive controller, and any menu pictures in `/var/opt/ui-elements` | Your scores and options |
| Seats | Speed, the seats' positions from Comfort, the iDrive controller, and any menu pictures in `/var/opt/ui-elements` | Which sides the driver and the menu are on. Comfort keeps the seat positions |
| Fault Scanner | Fault codes, the values stored with them, the type of each control unit that has codes, Check Control messages, service items, speed, revs and ignition before it clears codes, the iDrive controller, and any menu pictures in `/var/opt/ui-elements` | The last scan and your options |
| Vitals | Engine temperatures, revs, boost, injected fuel, battery charge, speed, tyre pressures and temperatures, fuel level, range, outside temperature, the pressure unit, the iDrive controller, and any menu pictures in `/var/opt/ui-elements` | The start, end, distance, time and fuel of the last trip, daily totals for a month, today's highest boost and revs, and your options. No places |
| GBA | Speed, to pause the game while you drive, the iDrive controller, and any menu pictures in `/var/opt/ui-elements` | Your games, save states and options |
| UI Elements | The pictures of iDrive's menus and the head unit's software version. No car signals | Copies of those pictures, and a list of them with the software version and the iDrive folders it looked in. Removing it deletes both |
| MTube | Speed, whether the car is started, the battery's charge and the iDrive controller | Your sign-in, saved videos, where each video was left, your last six searches, your options, the link to your phones, and yt-dlp. A video that you do not save is deleted after it has played. **Sign out** deletes the sign-in, and **Turn casting off** unlinks the phones |

The apps, except UI Elements, also keep a list of their own errors on the head unit, with the VIN, network addresses and positions taken out, and the model code and usage numbers that wait to be sent.

Other software has its own rules. The MGU Store downloads the apps from GitHub and can send anonymous [usage statistics](https://github.com/robertnisipeanu/mgu-store#usage-statistics), which you can turn off in the Store. IterioDev Comfort is separate too.

If any of this changes, this section will say so first.

## Licence

This project's own code is under the [MIT licence](LICENSE). You can use, change and share it, as long as you keep the copyright notice. MTube and Phone Mirror are the exceptions.

**MTube has a different licence:** everything in [`apps/mtube/`](apps/mtube) and both of its packages are under the [GPL, version 3 or later](apps/mtube/LICENSE). It includes changed code by other authors, who are named in its [NOTICE](apps/mtube/NOTICE). If you share a changed version, you must share its source under the same licence. [BUILD.md](apps/mtube/docs/BUILD.md) says what was changed and how to build it.

**Phone Mirror has a different licence too:** everything in [`apps/phone_mirror/`](apps/phone_mirror) and both of its packages are under the [GPL, version 3 or later](apps/phone_mirror/LICENSE), on the same terms. It includes changed code by other authors, who are named in its [licence list](apps/phone_mirror/THIRD_PARTY_LICENSES). Its [README](apps/phone_mirror/README.md) says how to build it.

The built-in Snake game is free for any use ([CC0](https://creativecommons.org/publicdomain/zero/1.0/)).

These parts belong to others and keep their own terms:

| Part | Used in | Terms |
|---|---|---|
| [idrive7-apps kit](https://github.com/cauliflowermossgrape/idrive7-apps) | All apps except UI Elements | MIT, [licence](kit-changes/LICENSE-idrive7-apps.txt) |
| [mGBA](https://github.com/mgba-emu/mgba) 0.10.3 | GBA | [MPL-2.0](https://github.com/mgba-emu/mgba/blob/0.10.3/LICENSE), used without changes. `apps/gba/build.sh` builds it from its source |
| Code by others in MTube's service | MTube | GPL and others, [all licences](apps/mtube/THIRD_PARTY_LICENSES) |
| [UxPlay](https://github.com/FDH2/UxPlay) 1.74 with playfair, and other code in Phone Mirror's service | Phone Mirror | GPL and others, [all licences](apps/phone_mirror/THIRD_PARTY_LICENSES) |
| Material Symbols by Google | The icons in MTube | Apache 2.0, [licence](apps/mtube/NOTICE) |
| [SponsorBlock](https://sponsor.ajay.app) | The parts of videos that MTube skips | CC BY-NC-SA 4.0 |
| Hind | Text, and the large digits in Pong | SIL Open Font License, [licence](kit-changes/OFL-Hind.txt) |
| Sarpanch | The large digits in Performance and Vitals | SIL Open Font License, [licence](apps/performance/NOTICE) |
| Noto Sans SC and Ubuntu | Text from the kit | SIL Open Font License and [Ubuntu Font Licence](https://ubuntu.com/legal/font-licence) |
| Cabin picture | Cabin lighting and its screenshots | BMW press photo, © BMW AG. |
| Seat picture | Seats, its package and its screenshots | From BMW's iDrive 8 software, © BMW AG. |

BMW, M and iDrive are trademarks of BMW AG. Game Boy Advance is a trademark of Nintendo. Pong is a trademark of Atari. YouTube is a trademark of Google. iPhone and AirPlay are trademarks of Apple. This project is not connected to any of these companies.

## What is in this repository

- `apps/`: the code of each app
- `packages/`: the finished apps, which are also under [Releases](../../releases)
- `kit-changes/`: the [tools](#tools)
- `icons/`, `screenshots/` and `store.json`: what the Store and this page show
