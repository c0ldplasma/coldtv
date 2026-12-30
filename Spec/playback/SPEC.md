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

1. Load the main session (`popout`). If it doesn't end in an ad, play it.
2. Otherwise try `popout-backup`, `site`, `embed`, `autoplay` in this order, and play the first that doesn't end in an ad.
   `-backup` is a second session of the same type. `autoplay` only goes up to 360p.
3. One that shows an ad or fails gets a new session, after being left alone for 10 s.
4. When all have ads, the video waits; what is already in the window stays.

When a playlist's address answers with 4xx, get a new one and try once more.

## Fixture notation

`playlist` stands for a playlist as Twitch sends it: `source` names the session, `from` is the number of the first
segment, and `kinds` has one letter per 2-second segment, `l` for live and `a` for an ad. Segment n starts 2n seconds
after 2026-12-29T22:17:20Z, and is `https://cdn/<source>-<kind><n>.ts`. `upcoming` lists announced segments. Playlists
in `expect` are the names between `https://cdn/` and `.ts`.
