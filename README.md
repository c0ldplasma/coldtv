# ColdTV

A Twitch client for Apple TV and Samsung TVs, for private use: followed and popular live channels, categories, a language
filter, search, channel pages with past broadcasts, chat with 7TV/BetterTTV/FrankerFaceZ emotes, and no ads.

The Apple TV app is in SwiftUI. The one for Samsung TVs, a web app, is in [`tizen/`](tizen/README.md), and
[`Spec/`](Spec/README.md) keeps both the same.

## Install

### Samsung TV

[Anleitung auf Deutsch](tizen/INSTALL.de.md)

ColdTV isn't in Samsung's store, so it's installed once from a computer. After that it updates itself.

**You need**

- a Samsung TV from 2018 or newer
- a computer (Windows, Mac or Linux) in the same network as the TV
- a Samsung account
- the file [`ColdTV.wgt`](https://github.com/c0ldplasma/coldtv/releases/latest/download/ColdTV.wgt)

It takes about 15 minutes.

#### 1. Find your computer's IP address

The TV asks for it in the next step. It looks like `192.168.178.20`.

- **Windows:** Settings → Network & internet → your network's properties → IPv4 address
- **Mac:** System Settings → Wi-Fi → Details… next to your network → IP address

#### 2. Turn on the TV's developer mode

1. Press **Home** and open **Apps**.
2. Type **1 2 3 4 5**. Without number keys on the remote, press its **123** button first. If nothing happens, scroll down to
   **App Settings** in Apps and type it there.
3. In the window that opens, turn **Developer mode** on, enter your computer's IP address as **Host PC IP**, and press **OK**.
4. **Unplug the TV for 30 seconds.** Turning it off with the remote isn't enough.

#### 3. Install ColdTV

1. Get **Apps2Samsung** from its [download page](https://github.com/Apps2Samsung/Apps2Samsung/releases/latest) and open it:
   on Windows the `win-x64.msi`, on a Mac the `macos-arm64.dmg` (Apple chip) or `macos-x64.dmg` (Intel). It's a free, open
   source program by other developers.
2. It should find your TV. If not, choose **Add TV by IP…** in its **⋯** menu.
3. Choose **Install a file…** and then `ColdTV.wgt`.
4. Sign in to your Samsung account when it asks. Samsung then creates a certificate for your TV, which every app installed
   this way needs.

#### 4. Log in

Open ColdTV on the TV, scan the code with your phone and confirm it on Twitch.

#### If something doesn't work

| Problem | What helps |
| --- | --- |
| The TV isn't found, or refuses the connection | Check that both are in the same network and the IP address on the TV is still your computer's. Unplug the TV for two minutes. |
| The IP address on the TV is wrong | Type 1 2 3 4 5 in Apps again, change it, and unplug the TV. |
| Windows blocks Apps2Samsung without a way to open it | That's Smart App Control. Don't turn it off for this: use another computer. |
| "Author certificate not match" | Remove ColdTV from the TV and install it again. You then have to log in again. |
| The Samsung sign-in says "Access denied" | Open the sign-in link in another browser than Firefox. |

### Apple TV

1. On the Apple TV: Settings → Remotes and Devices → Remote App and Devices. In Xcode: Window → Devices and Simulators,
   select the Apple TV and enter the code it shows.
2. Open `ColdTV.xcodeproj`, choose the Apple TV as the destination and run. For daily use pick the Release
   configuration (Product → Scheme → Edit Scheme → Run).
3. Log in by scanning the code on the TV with a phone.

## Remote

| Button | In a stream |
| --- | --- |
| Click | Show the controls: pause, quality and low latency, channel page, show/hide chat, chat layout, send a message |
| Play/Pause | Pause, or go on live |
| Back | Hide the controls, then leave the stream |

**Chat layout** puts the chat beside the video or over it. Over the video, each click goes to the next position (every
corner and side), height or background strength, visible right away.

In the lists, a long press on a stream opens the channel's page, and one on a past broadcast starts it from the
beginning. Otherwise broadcasts go on where they were left.

## How it works

- `ColdTVCore/` holds everything without UI, with tests (`swift test --package-path ColdTVCore`).
- `App/` holds the SwiftUI app.
- **Login** is Twitch's device code flow with the client id of Twitch's own TV app. That isn't official: Twitch could
  block it, or act against the account. The token doesn't expire, stays on the TV, and is revoked by logging out.
- **Video**: `LiveStreamSource` gets the playlists the way Twitch's website does. This is not a public API; when streams
  stop loading, look there first (the client id and query hash in `accessToken`).
- **Ads**: Twitch splices ads into the playlist. `LiveStreamSource` then takes the stream from another player type, as
  [vaft](https://github.com/pixeltris/TwitchAdSolutions) does, and `PlaylistStitcher` joins both by their clock times
  into one playlist, so the player doesn't notice. When every source has an ad, the video waits until it ends.
- **Logged in, the 360p stream never has ads**, so it's the last resort. Twitch only accepts logins of its own apps for
  video.
- **Chat** is read anonymously over IRC and sent through Helix. New messages wait for the video, which runs a few
  seconds behind (Chat layout → In sync).
- **Low latency** also plays the segments Twitch announces while they are still being recorded
  (`#EXT-X-TWITCH-PREFETCH`): 3 to 4.5 seconds behind instead of 7.
- **Past broadcasts** play in the system's player. "Jump to" in its bar goes to any time in two clicks. Positions are kept on this Apple TV only.
- **Follow** shows a QR code, because Twitch lets no other app follow channels.
- **Go-live notices** (`LiveNotices`) check the followed channels every minute while the app is open. Settings has a
  switch for them.
- **Texts** are in English in the code, with the German translation in `App/Localizable.xcstrings`. The app follows the
  Apple TV's language.

## License

ColdTV is distributed under the AGPLv3 licence, see [LICENSE](LICENSE). The dependencies remain under their original
licenses. It isn't affiliated with Twitch.
