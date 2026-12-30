# Live playback without ads

Twitch splices ads into the playlist of a viewing session. Sessions of other player types often have none at the same
moment, and all of them carry the same clock times. So during an ad the picture comes from another session.

## Reading playlists (`variants`, `media`)

- Qualities are sorted by height, then frame rate, best first. The name is the height with `p`, plus the frame rate from
  50 on (`1080p60`, `480p`). Entries without a resolution (audio only) are left out.
- A chosen quality that doesn't exist becomes the one closest in height, going by the main session's list, or else by
  the number in its name. No choice means the best one.
- A playlist has ads when it contains `stitched`. Only then, a segment whose title isn't `live` is an ad.
- A segment without a date starts where the one before it ends.
- `#EXT-X-TWITCH-PREFETCH` announces segments that are still being recorded. They get the last segment's length, and are
  ignored in a playlist with ads, where they may be ads themselves.

## Joining sessions (`stitcher`)

- A segment is added when it starts no earlier than 0.5 s before the end of the last one. Ads never are.
- `#EXT-X-DISCONTINUITY` marks a change of source or of initialization, and a gap of more than 0.5 s.
- Media sequence and discontinuity sequence count what has left the window (15 segments), and never go down.

## Choosing the session (`live-source`)

On many channels every new session starts with an ad of about 15 seconds, whatever its type. That time passes from when
the session is opened, also when nothing is loaded from it. So sessions are kept.

1. Load the main session (`popout`). If it doesn't end in an ad, play it.
2. Otherwise try `site`, `popout-backup`, `embed`, `autoplay` in this order, and play the first that doesn't end in an ad.
   `-backup` is a second session of the same type. `autoplay` only goes up to 360p, but never has ads with the user's login.
3. A session that shows an ad is kept, because a new one could start with another. Only after 20 s of ads is it replaced.
4. One that fails is replaced after 10 s.
5. When all have ads, the video waits; what is already in the window stays.

When a playlist's address answers with 4xx, get a new one and try once more.

- **Login:** only sent when opening `autoplay`, because it changes nothing for the others. When Twitch answers 401, that
  session is opened without. Sessions opened with another login aren't used again.
- **Between streams:** a channel's sessions are kept for 10 minutes, also when the quality changes or the stream is left.
- **Not in advance:** nothing is opened for a channel before the user opens its stream.

## Fixture notation

`playlist` stands for a playlist as Twitch sends it: `source` names the session, `from` is the number of the first
segment, and `kinds` has one letter per 2-second segment, `l` for live and `a` for an ad. Segment n starts 2n seconds
after 2026-12-29T22:17:20Z, and is `https://cdn/<source>-<kind><n>.ts`. `upcoming` lists announced segments. Playlists
in `expect` are the names between `https://cdn/` and `.ts`.
