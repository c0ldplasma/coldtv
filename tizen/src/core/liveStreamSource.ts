import { checked, HTTPError, transport, type Transport } from "./http.ts";
import { parseMedia, type MediaPlaylist, type MediaSegment, type StreamVariant } from "./m3u8.ts";
import { StreamError } from "./playbackAccess.ts";
import { PlaylistStitcher } from "./playlistStitcher.ts";
import type { StreamSessions } from "./streamSessions.ts";

export type PlaybackStatus =
  | { kind: "live"; quality: string }
  /** An ad runs in the main stream; the picture comes from a backup source. */
  | { kind: "blockingAd"; quality: string }
  /** An ad runs in every source; nothing to show until it ends. */
  | { kind: "waitingForAd" };

/** There is nothing to play yet. */
export class WaitingForAd extends Error {}

export interface LiveStreamOptions {
  sessions: StreamSessions;
  /** The name of a variant, or null for the best one. */
  quality: string | null;
  /** Whether to play segments while they are still being recorded. */
  isLowLatency: boolean;
  onStatus: (status: PlaybackStatus) => void;
  transport?: Transport;
  now?: () => number;
}

/**
 * Loads a channel's live playlist and replaces ads with the stream itself. See Spec/playback/SPEC.md.
 *
 * The idea is that of TwitchAdSolutions' "vaft" script (https://github.com/pixeltris/TwitchAdSolutions): Twitch puts
 * ads into a viewing session, and sessions of other player types often have none at the same moment.
 */
export class LiveStreamSource {
  static readonly mainPlayer = "popout";
  /**
   * In order of preference: all but the last have every quality. That one goes up to 360p, but never has ads when the
   * viewer is logged in.
   */
  static readonly backupPlayers = ["site", "popout-backup", "embed", "autoplay"];
  /** How long a backup that failed is left alone, in milliseconds. */
  static readonly backupPause = 10_000;
  /** How long a backup may show ads before a new session is tried: longer than the ad every session may start with. */
  static readonly backupPatience = 20_000;

  private readonly options: LiveStreamOptions;
  private readonly send: Transport;
  private readonly now: () => number;
  private readonly pausedUntil: Record<string, number | undefined> = {};
  private readonly adSince: Record<string, number | undefined> = {};
  private readonly stitcher = new PlaylistStitcher();
  private status = "";

  constructor(options: LiveStreamOptions) {
    this.options = options;
    this.send = options.transport ?? transport;
    this.now = options.now ?? Date.now;
  }

  /** The names of the qualities, best first. */
  async qualities(): Promise<string[]> {
    return (await this.options.sessions.variants(LiveStreamSource.mainPlayer)).map((variant) => variant.name);
  }

  /** The current playlist for the player, free of ads. */
  async playlist(): Promise<string> {
    const main = await this.mainPlaylist();
    this.stitcher.append(this.segments(main.playlist), LiveStreamSource.mainPlayer);
    if (!main.playlist.hasAds || !endsInAd(main.playlist)) {
      this.report({ kind: "live", quality: main.quality });
      return this.stitcher.render(main.playlist.hasEnded);
    }

    for (const player of LiveStreamSource.backupPlayers) {
      if ((this.pausedUntil[player] ?? 0) > this.now()) continue;
      try {
        const backup = await this.load(player);
        // The end of the playlist is what comes next, so an ad there means this source is in a break as well.
        this.stitcher.append(this.segments(backup.playlist), player);
        if (backup.playlist.segments.length > 0 && !endsInAd(backup.playlist)) {
          this.adSince[player] = undefined;
          this.report({ kind: "blockingAd", quality: backup.quality });
          return this.stitcher.render();
        }
        // A new session may start with an ad of its own, so this one gets the time to finish.
        const since = this.adSince[player] ?? this.now();
        this.adSince[player] = since;
        if (this.now() - since < LiveStreamSource.backupPatience) continue;
      } catch {
        // The next source may still work.
        this.pausedUntil[player] = this.now() + LiveStreamSource.backupPause;
      }
      this.adSince[player] = undefined;
      this.options.sessions.close(player);
    }
    this.report({ kind: "waitingForAd" });
    if (this.stitcher.isEmpty) throw new WaitingForAd();
    return this.stitcher.render();
  }

  private segments(playlist: MediaPlaylist): MediaSegment[] {
    return this.options.isLowLatency ? playlist.segments.concat(playlist.upcoming) : playlist.segments;
  }

  private report(status: PlaybackStatus): void {
    const key = JSON.stringify(status);
    if (key === this.status) return;
    this.status = key;
    this.options.onStatus(status);
  }

  private async mainPlaylist(): Promise<{ playlist: MediaPlaylist; quality: string }> {
    try {
      return await this.load(LiveStreamSource.mainPlayer);
    } catch (error) {
      if (!(error instanceof HTTPError) || error.status < 400 || error.status >= 500) throw error;
      // Playlist addresses expire, and change when the streamer reconnects.
      this.options.sessions.close(LiveStreamSource.mainPlayer);
      return this.load(LiveStreamSource.mainPlayer);
    }
  }

  private async load(player: string): Promise<{ playlist: MediaPlaylist; quality: string }> {
    const { sessions, quality } = this.options;
    const variants = await sessions.variants(player);
    const variant = pickVariant(quality, variants, sessions.known(LiveStreamSource.mainPlayer));
    if (!variant) throw new StreamError("offline");
    return { playlist: parseMedia(await checked({ url: variant.url }, this.send)), quality: variant.name };
  }
}

function endsInAd(playlist: MediaPlaylist): boolean {
  const last = playlist.segments[playlist.segments.length - 1];
  return last === undefined || last.isAd;
}

/** The variant called `quality`, or else the one closest to its size. */
export function pickVariant(
  quality: string | null, variants: StreamVariant[], main: StreamVariant[],
): StreamVariant | undefined {
  if (quality === null) return variants[0];
  const exact = variants.find((variant) => variant.name === quality);
  if (exact) return exact;
  const height = main.find((variant) => variant.name === quality)?.height ?? (parseInt(quality, 10) || Infinity);
  let closest = variants[0];
  for (const variant of variants) {
    if (closest && Math.abs(variant.height - height) < Math.abs(closest.height - height)) closest = variant;
  }
  return closest;
}
