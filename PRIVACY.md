# Privacy in detail

The [README](README.md#privacy) has the short version. The apps have no accounts of their own and no adverts, and do not track you.

## What an app sends

UI Elements sends nothing and has no internet. Every other app sends this while the Store's internet is on for it, unless **Share reports** is off:

| When | What |
|---|---|
| Once a day | The app and its version, iDrive 7 or 8, the car's model code (such as G20 for a 3 Series), the year and week of the head unit's software (such as 23w07), whether the app was opened, and whether this is its first report ever and its first this month. After days without internet, also the dates the app was used. The country is worked out from the network address when the report arrives |
| After a day the app was opened | Which of its own pages were opened, such as Options, and the time on the screen as one of five steps, from under 1 minute to over an hour. Never what you typed, chose or played |
| When something in the app fails | The error text, whether it was a crash, how often it happened, and up to 15 lines of the app's own log from just before it |

Each day of use, its pages and time, and each error has a random number, so that one sent twice is counted once. A number is never used again, so it does not link reports or say which car they came from.

An error can hold a value the app was working with, such as a temperature. The app takes out anything shaped like a VIN, an IPv4 network address or an exact position, and it is done again when the report arrives.

Never in a report: your name, the VIN, an id of the car or the head unit, your position, your car's fault codes and the values stored with them, performance results, the names of your games, save states, your YouTube account, what you watch, search for, save or cast in MTube, or the picture, phone names, codes and Bluetooth name in Phone Mirror.

What could not be sent waits on the head unit: at most 62 days of use and 40 different errors for each app. With **Share reports** off nothing is sent, and what happened while it was off is not sent later.

An app that is no longer listed in the README keeps working and sends the same reports until you remove it or turn **Share reports** off.

## What is kept

Reports go to the developer and are stored with outside providers. They are used to count how the apps are used and to fix errors.

- **Totals:** daily and monthly numbers for each app. Country, model, software, pages and time are each a separate total, for example "G20: 3". They are never stored with each other or with an error. While only a few cars use an app, a total can describe a single car.
- **Country:** the country of the internet connection. A region, town or position is never used.
- **Errors:** one entry for each different fault. The full text is deleted after about ten weeks, except each app's latest crash, which stays until a newer one replaces it.
- **Random numbers:** in a scrambled form for about ten weeks, only to leave out repeats.
- **Your network address:** seen when the app connects, as with any website, but not stored or logged. A scrambled form of it is kept for at most three days, only to limit how much one address can send.

Single usage reports are not kept. The errors, with unusual words blanked out, and the daily totals are also kept in a private list, with no end date. It is only for the developer and the tools used to fix the apps. Downloads of each app are counted too. Nothing is sold or used for adverts.

Because nothing in a report says which car it came from, a single report cannot be found or deleted afterwards.

## What MTube sends to others

MTube also connects to these, whether **Share reports** is on or off:

- **YouTube and Google** receive what any YouTube app sends them: what you search for and play, your network address and, if you sign in, your account. If you are signed in, they also receive which videos you watch and how far, for your history. With casting on, they receive what is playing and where it is, so that your phone can show it.
- **SponsorBlock** (sponsor.ajay.app) is asked which parts to skip, by a shortened code that many videos share. It is asked for every video, also with **Skip sponsor parts** off.
- **GitHub** gives MTube yt-dlp the first time you use it, and is then asked about once a day for a newer one.

SponsorBlock and GitHub also see your network address.

## What GBA sends to others

GBA connects to others only if you add a games source, whether **Share reports** is on or off:

- **GitHub** receives your request when you browse the repo you entered and when you download a game: the repo name, the file path, and your network address. It is asked over HTTPS, without any sign-in. The repo address is kept on the head unit and is never put in the reports above.

## Phone Mirror

The phone's picture goes straight from the phone to the head unit over their own Wi-Fi. It is not kept or sent to anyone. The service listens, and opens the head unit's firewall for the phone, only while the app is open, for up to a minute after, or while a phone you left connected is still mirroring. A new phone needs the code from the car's screen.

## What stays on the head unit

| App | Reads from the car | Keeps on the head unit |
|---|---|---|
| Cabin Lighting | The car's model, interior lights and the type of unit that controls them, revs, oil temperature, torque, drive mode, indicators, doors, day or night, whether the car is on or awake, seat and steering wheel heating, the iDrive controller, and any menu pictures in `/var/opt/ui-elements` | Your car, colours, looks and options |
| Fault Scanner | Fault codes, the values stored with them, the type of each control unit that has codes, Check Control messages, service items, speed, revs and ignition before it clears codes, the iDrive controller, and any menu pictures in `/var/opt/ui-elements` | Your last 30 scans, with their date and time, each unit's codes and type, and what changed since the scan before, and your options. The stored values are not kept. **Delete saved scans** deletes the scans |
| GBA | Speed, to pause the game while you drive, the iDrive controller, and any menu pictures in `/var/opt/ui-elements` | Your games, your three save states and the resume state, the GitHub repo you set as a games source, games you download from it, and your options |
| MTube | Speed, whether the car is started, the battery's charge and the iDrive controller | Your sign-in, saved videos, where each video was left, your last six searches, your options, the link to your phones, and yt-dlp. A video that you do not save is deleted after it has played. **Sign out** deletes the sign-in, and **Turn casting off** unlinks the phones |
| Performance | Speed, acceleration, revs, gear, outside temperature, the iDrive controller, and any menu pictures in `/var/opt/ui-elements` | Your results with their date and time, the last two dyno runs, and your options |
| Phone Mirror | Speed, whether the car is started, the car's own Bluetooth name (which can hold the last digits of the VIN, and which phones on the same Wi-Fi can see while the app is open), the iDrive controller, and any menu pictures in `/var/opt/ui-elements` | The names and keys of the phones that may connect, the receiver's own key, and your options |
| Pong | Speed and gear (to know if the car is in Park), the iDrive controller, and any menu pictures in `/var/opt/ui-elements` | Your scores and options |
| Seats | Speed, the seats' positions from Comfort, the iDrive controller, and any menu pictures in `/var/opt/ui-elements` | Which sides the driver and the menu are on. Comfort keeps the seat positions |
| UI Elements | The pictures of iDrive's menus and the head unit's software version. No car signals | Copies of those pictures, and a list of them with the software version and the iDrive folders it looked in. Removing it deletes both |
| Vitals | Engine temperatures, revs, boost, injected fuel, battery charge, speed, tyre pressures and temperatures, fuel level, range, outside temperature, the pressure unit, the iDrive controller, and any menu pictures in `/var/opt/ui-elements` | The start, end, distance, time and fuel of your last 100 drives, the totals of the trip counter since its reset, daily totals for a month, today's highest boost and revs, and your options. No places |

The apps, except UI Elements, also keep a list of their own errors, with anything shaped like a VIN, an IPv4 network address or an exact position taken out, and the model code and usage numbers that wait to be sent.

The [MGU Store](https://github.com/robertnisipeanu/mgu-store#usage-statistics) and IterioDev Comfort have their own rules. The Store can send anonymous usage statistics, which you can turn off there.

## Changes and questions

If any of this changes, this page will say so first. For questions, open an [issue](../../issues). Issues are public, so leave out anything private.
