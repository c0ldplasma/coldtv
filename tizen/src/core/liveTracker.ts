import type { LiveStream } from "./twitchAPI.ts";

/** A stream that drops out for less than this has only had connection problems. In milliseconds. */
const interruption = 15 * 60 * 1000;

/** Notices when followed channels go live. */
export class LiveTracker {
  /** When each channel was last seen live. Null until the first look, which only tells who is live already. */
  private lastSeen: Record<string, number> | null = null;

  /** The streams that have started since the last call. */
  update(streams: LiveStream[], now: number): LiveStream[] {
    const known = this.lastSeen;
    const seen: Record<string, number> = {};
    for (const id of Object.keys(known ?? {})) if (now - known![id]! < interruption) seen[id] = known![id]!;
    for (const { channel } of streams) seen[channel.id] = now;
    this.lastSeen = seen;
    if (!known) return [];
    return streams.filter(({ channel, startedAt }) => {
      const last = known[channel.id];
      if (last !== undefined && now - last < interruption) return false;
      // After a long break without looking, e.g. on standby, old streams are no news.
      return startedAt === null || now - startedAt < interruption;
    });
  }
}
