# ColdTV for Samsung TVs

The Samsung version of ColdTV, a web app in TypeScript for TVs from 2018 on (Tizen 4.0, Chromium 56). It does the same as
the Apple TV app, kept so by [`Spec/`](../Spec/README.md), and follows the TV's language in German and English.

```sh
npm install
npm start           # builds, and serves updates; try the app at http://localhost:8787/tv/index.html
npm test            # the same cases as the Apple TV app, see ../Spec
npm run check       # types
```

In a browser, the arrow keys, Enter, Escape (back) and Space (pause) are the remote. It needs one that plays H.264, so
Chrome or Safari, not plain Chromium.

## Install once, update by itself

Updates come from <https://plasmari-coldtv.pages.dev>, a Cloudflare Pages project. To publish one:

```sh
npm run deploy      # checks, tests, builds and uploads; the TVs get it at their next start
```

To run your own, use a Pages project of yours in `package.json`, and your own Twitch app in `src/core/twitchAuth.ts`.

The first time, sign in with `npx wrangler login --scopes account:read user:read pages:write`: without the scopes it asks
for the whole account. `node build.mjs https://the.address/` alone makes two things:

- `dist/wgt/` is the shell (`src/shell/`). It is signed and installed on the TV once, and contains the app as it is now.
- `dist/web/` goes to the address. The shell gets the app from there at every start, and keeps it for when there is no
  connection. A version that fails to start twice in a row is dropped until a newer one is there.

Only a new icon, name or permission (`config.xml`), a new address or a change to the shell needs another installation.
Whoever controls the address controls the app on every TV, so protect that account well.

### Installing on a TV

The easy way is in the [main README](../README.md#samsung-tv), with `dist/ColdTV.wgt` and a certificate of one's own. The
file is also on the [releases page](https://github.com/c0ldplasma/coldtv/releases). With Samsung's own tools it needs Samsung's Tizen Studio command line tools with `cert-add-on`, and a Samsung certificate profile called `ColdTV` that
lists the TV's device ID (DUID). Its files are in `~/SamsungCertificate/ColdTV`: keep a backup, updates of the installed
part have to be signed with the same author certificate.

1. On the TV: Apps, type `12345`, turn on developer mode, enter this computer's IP address, and restart the TV.
2. `sdb connect <TV's IP address>`
3. `tizen install-permit -s <TV's IP address>:26101`, once per TV. 2018 TVs fail with `118012` without it.
4. `mkdir -p dist/signed`, then `tizen package -t wgt -s ColdTV -o dist/signed -- dist/wgt`. Don't publish that one: it
   contains the name and email address of the certificate.
5. `tizen install -n ColdTV.wgt -s <TV's IP address>:26101 -- dist/signed`

## Relay

Twitch only lets its own website read the list of a stream's qualities, and refuses live playlists to pages without a web
address. `functions/relay.js` fetches those for TVs that are refused, and the chat's history for TVs that don't trust its
server. It runs at the update address, and only when a TV needs it: a 2018 TV (GQ55Q6FNG) does for the history. The video
always comes from Twitch directly; if a TV may not load past broadcasts, its own player does.

## Differences from the Apple TV app

- Glass instead of the system's look, and own controls for past broadcasts: left and right go 10 seconds, up and down 5
  minutes. Holding left or right gets faster with the length of the video. A picture shows where it would go on, and OK
  or a short wait goes there.
- The login is in the app's storage; a TV app has no keychain.
- **Settings → Technical details** shows dropped frames, stalls and what goes through the relay in the player.

Icons are from Google's Material Icons (Apache License 2.0).

## Glass

Controls look like ColdChat's `Glass`: a blur of 24, a tint and a hairline. Browsers before Chromium 76 can't blur what
is behind an element, so `glass.ts` draws a tiny copy of it, which looks blurred when scaled up. If a TV doesn't let its
video be copied, as on the 2018 one, the glass over video is only tinted. The Apple TV app keeps the system's own look.

## Old browsers

The metadata track hls.js adds for ID3 tags crashes the app on 2018 TVs, so it's off (`livePlayer.ts`).

esbuild rewrites newer syntax for Chromium 56. Functions and styles it can't rewrite are listed in `compatibility.mjs`,
and the build fails when `src/` uses one.
