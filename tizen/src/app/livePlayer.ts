import Hls from "hls.js/dist/hls.light.js";
import type { HlsConfig, Loader, LoaderCallbacks, LoaderConfiguration, PlaylistLoaderContext } from "hls.js";
import { LiveStreamSource, WaitingForAd, type PlaybackStatus } from "../core/liveStreamSource.ts";
import { transport } from "../core/http.ts";
import { StreamError } from "../core/playbackAccess.ts";
import { Relay } from "../core/relay.ts";
import { StreamSessionStore } from "../core/streamSessions.ts";
import { account } from "./account.ts";

export type PlayerState = { kind: "loading" } | { kind: "playing" } | { kind: "failed"; error: unknown };

/** Kept for all channels, so only the first one has to find out what Twitch refuses this TV. */
export const relay = new Relay(`${window.ColdTVShell?.updateURL ?? "/"}relay`, transport);

/** Kept for all channels, because a new session often starts with an ad. */
const sessions = new StreamSessionStore(relay.transport, () => account.api?.token.accessToken ?? null);

/** The metadata track hls.js adds for these crashes the whole app on 2018 TVs, and nothing here reads it. */
export const withoutMetadata = {
  enableID3MetadataCues: false, enableEmsgMetadataCues: false, enableDateRangeMetadataCues: false,
};

/** Plays one channel, and starts over by itself when playback breaks. */
export class LivePlayer {
  state: PlayerState = { kind: "loading" };
  status: PlaybackStatus | null = null;
  qualities: string[] = [];
  stalls = 0;
  restarts = 0;
  lastProblem = "";
  readonly login: string;

  private readonly video: HTMLVideoElement;
  private readonly onChange: () => void;
  private hls: Hls | null = null;
  /** Counts the starts, so that what belongs to an earlier one can tell it is over. */
  private run = 0;
  private timers: number[] = [];

  constructor(video: HTMLVideoElement, login: string, onChange: () => void) {
    this.video = video;
    this.login = login;
    this.onChange = onChange;
    video.addEventListener("waiting", () => {
      if (this.state.kind === "playing" && !video.paused) this.stalls += 1;
    });
  }

  /** Seconds between the streamer and the picture. */
  get latency(): number | null {
    const date = this.hls?.playingDate;
    return date ? (Date.now() - date.getTime()) / 1000 : null;
  }

  start(quality: string | null, isLowLatency: boolean): void {
    this.stop();
    const run = this.run;
    this.set({ kind: "loading" });
    this.play(run, quality, isLowLatency).catch((error: Error) => {
      if (run !== this.run) return;
      this.set({ kind: "failed", error });
      // The streamer may come back.
      this.restart(run, quality, isLowLatency, error.message, error instanceof StreamError ? 15_000 : 2000);
    });
  }

  stop(): void {
    this.run += 1;
    for (const timer of this.timers) window.clearTimeout(timer);
    this.timers = [];
    this.hls?.destroy();
    this.hls = null;
  }

  togglePause(): void {
    if (this.video.paused) {
      // The playlist only reaches back half a minute, so go on live.
      const live = this.hls?.liveSyncPosition;
      if (live) this.video.currentTime = live;
      void this.video.play();
    } else {
      this.video.pause();
    }
    this.onChange();
  }

  private async play(run: number, quality: string | null, isLowLatency: boolean): Promise<void> {
    const source = new LiveStreamSource({
      sessions: sessions.sessions(this.login), quality, isLowLatency, transport: relay.transport,
      onStatus: (status) => {
        if (run !== this.run) return;
        this.status = status;
        this.onChange();
      },
    });
    this.qualities = await source.qualities();
    // Takes a moment when every source starts with an ad.
    for (;;) {
      if (run !== this.run) return;
      try {
        await source.playlist();
        break;
      } catch (error) {
        if (!(error instanceof WaitingForAd)) throw error;
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    }
    if (run !== this.run) return;

    const hls = new Hls({
      pLoader: playlistLoader(source),
      // Counted from the end of the playlist, which with low latency has segments that are still being recorded.
      liveSyncDuration: isLowLatency ? 5 : 7,
      liveMaxLatencyDuration: isLowLatency ? 12 : 20,
      // Players on 2018 and 2019 TVs stall without this: https://github.com/video-dev/hls.js/discussions/5300
      liveDurationInfinity: true,
      ...withoutMetadata,
      backBufferLength: 10,
      maxBufferLength: 20,
    } satisfies Partial<HlsConfig>);
    this.hls = hls;
    hls.on(Hls.Events.ERROR, (_, data) => {
      if (run !== this.run) return;
      this.lastProblem = `${data.details}${data.error ? `: ${data.error.message}` : ""}`;
      if (data.fatal) this.restart(run, quality, isLowLatency, this.lastProblem, 1000);
    });
    // Only has to look like a playlist; the loader ignores it.
    hls.loadSource("https://coldtv.invalid/live.m3u8");
    hls.attachMedia(this.video);
    hls.on(Hls.Events.MANIFEST_PARSED, () => void Promise.resolve(this.video.play()).catch(() => this.onChange()));

    // Tells the store that the channel is still being watched.
    const keepSessions = () => {
      if (run !== this.run) return;
      sessions.sessions(this.login);
      this.timers.push(window.setTimeout(keepSessions, 60_000));
    };
    keepSessions();

    let lastTime = -1;
    let lastProgress = Date.now();
    const watch = () => {
      if (run !== this.run) return;
      if (this.video.currentTime !== lastTime) {
        if (lastTime > 0 && this.state.kind !== "playing") this.set({ kind: "playing" });
        lastTime = this.video.currentTime;
        lastProgress = Date.now();
      }
      if (this.video.paused || this.status?.kind === "waitingForAd") lastProgress = Date.now();
      // Nothing for a while: the stream has ended, or the player is stuck. Loading it again tells which.
      if (Date.now() - lastProgress > 12_000) this.restart(run, quality, isLowLatency, "stuck", 0);
      else this.timers.push(window.setTimeout(watch, 500));
    };
    watch();
  }

  private restart(run: number, quality: string | null, isLowLatency: boolean, reason: string, delay: number): void {
    if (run !== this.run) return;
    this.restarts += 1;
    this.lastProblem = reason;
    this.hls?.destroy();
    this.hls = null;
    this.timers.push(window.setTimeout(() => this.start(quality, isLowLatency), delay));
  }

  private set(state: PlayerState): void {
    this.state = state;
    this.onChange();
  }
}

/** Hands hls.js the playlists of a `LiveStreamSource`. The video segments are loaded by hls.js itself. */
function playlistLoader(source: LiveStreamSource): NonNullable<HlsConfig["pLoader"]> {
  return class implements Loader<PlaylistLoaderContext> {
    context: PlaylistLoaderContext | null = null;
    stats = {
      aborted: false, loaded: 0, retry: 0, total: 0, chunkCount: 0, bwEstimate: 0,
      loading: { start: 0, first: 0, end: 0 }, parsing: { start: 0, end: 0 }, buffering: { start: 0, first: 0, end: 0 },
    };

    load(context: PlaylistLoaderContext, _: LoaderConfiguration, callbacks: LoaderCallbacks<PlaylistLoaderContext>) {
      this.context = context;
      const { stats } = this;
      stats.loading.start = performance.now();
      source.playlist().then(
        (data) => {
          if (stats.aborted) return;
          stats.loading.first = stats.loading.end = performance.now();
          stats.loaded = stats.total = data.length;
          callbacks.onSuccess({ url: context.url, data }, stats, context, null);
        },
        (error: Error) => {
          if (!stats.aborted) callbacks.onError({ code: 0, text: error.message }, context, null, stats);
        });
    }

    abort() {
      this.stats.aborted = true;
    }

    destroy() {
      this.stats.aborted = true;
    }
  } as unknown as NonNullable<HlsConfig["pLoader"]>;
}
