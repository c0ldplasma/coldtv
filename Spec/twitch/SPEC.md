# Twitch

- **Login**: device code flow, as Twitch's own TV app: for video, Twitch only accepts logins of its own apps. The token
  doesn't expire, and logging out revokes it. The QR code's address contains the code, so scanning is enough. After a 401 the app tries to renew it, which works only once per token, so
  requests that fail at the same time share one renewal. When that is refused, as it is for the TV app, the app logs
  out. Settings and positions in videos are kept.
- **Lists** refresh every 60 seconds while they are visible. An entry that can't be read is skipped.
- **Search** (`search`): live channels first, then the offline ones.
- **Past broadcasts** (`videos`, `watch-progress`) go on where they were left, unless less than 30 seconds in or within
  the last 60 seconds. The position is stored every 10 seconds, for up to 500 broadcasts, and only on this TV.
- **Go-live notices** (`live-tracker`): the followed channels are checked every 60 seconds while the app is open. A stream
  that was gone for less than 15 minutes is no news, nor is one that started longer ago than that.
- **Following** isn't possible through the public API: a QR code opens the channel on the phone, and the app checks every 3
  seconds whether it has worked.
