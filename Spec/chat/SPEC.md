# Chat

Read anonymously over IRC (`wss://irc-ws.chat.twitch.tv`), sent through the public API. The last 50 messages from before
joining come from recent-messages.robotty.de, also after a reconnect; messages already there aren't added again.

- **Emotes** (`emotes`): Twitch, 7TV, BetterTTV and FrankerFaceZ. The channel's win over global ones, and 7TV's over the
  others. Overlays are drawn on top of the emote before them. Effects on other emotes (flip, grow) aren't supported.
- **Words** (`tokens`): Twitch counts positions in Unicode scalars. A mention of the viewer is marked.
- **Messages** (`message`): a reply doesn't repeat the name it answers, which stands above it. A display name that isn't
  the login in other capitals gets the login in brackets. Dark name colors are mixed with white, 10 % at a time, until
  their luminance is at least 115 of 255. Without a color, the name picks one of Twitch's defaults.
- **Waiting for the video** (`log`): with "In sync" on, a message shows up as long after it was sent as the picture is
  behind the streamer, in order of arrival. Timeouts and deleted messages remove what is on screen. 60 messages are
  kept, 40 are drawn, and the screen changes four times a second at most.
- **Layout** (`layout`): beside the video or over it. Over it, a click goes to the next position, clockwise, the next
  height or the next background; an unknown value starts over.
- **Connection**: a ping every 20 seconds; without an answer in 10 it connects again, after 1, 2, 4 … 16 seconds.

In the fixtures the channel has the emote `Kappa` (`https://e/kappa`), the overlay `TopHat` (`https://e/hat`) and the badge
`subscriber/3` (`https://b/3`), and the viewer is `coldfan`. Emotes in `expect` are given by address.
