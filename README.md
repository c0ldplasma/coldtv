# ColdTV

A Twitch client for Apple TV in SwiftUI, for private use: followed and popular live channels, categories, a language
filter, search, channel pages with past broadcasts, chat with 7TV/BetterTTV/FrankerFaceZ emotes, and no ads.

A version for Samsung TVs is in [`tizen/`](tizen/README.md). [`Spec/`](Spec/README.md) keeps both the same.

## Install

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
- **Login** is Twitch's device code flow with ColdChat's client id. The token renews itself and is in the keychain.
- **Video**: `LiveStreamSource` gets the playlists the way Twitch's website does. This is not a public API; when streams
  stop loading, look there first (the client id and query hash in `accessToken`).
- **Ads**: Twitch splices ads into the playlist. `LiveStreamSource` then takes the stream from another player type, as
  [vaft](https://github.com/pixeltris/TwitchAdSolutions) does, and `PlaylistStitcher` joins both by their clock times
  into one playlist, so the player doesn't notice. When every source has an ad, the video waits until it ends.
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
