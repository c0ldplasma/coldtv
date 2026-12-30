import assert from "node:assert/strict";
import { test } from "node:test";
import type { Transport } from "../src/core/http.ts";
import { LiveStreamSource, pickVariant, WaitingForAd, type PlaybackStatus } from "../src/core/liveStreamSource.ts";
import { parseMedia, parseVariants, type MediaSegment } from "../src/core/m3u8.ts";
import { PlaylistStitcher } from "../src/core/playlistStitcher.ts";
import { StreamSessions, StreamSessionStore } from "../src/core/streamSessions.ts";
import { fixtures } from "./fixtures.ts";

const start = Date.parse("2026-12-29T22:17:20Z");

/** The notation of Spec/playback/SPEC.md. */
interface FakePlaylist {
  source: string;
  from: number;
  kinds: string;
  upcoming?: string[];
}

function text({ source, from, kinds, upcoming = [] }: FakePlaylist): string {
  const lines = ["#EXTM3U", "#EXT-X-VERSION:3", "#EXT-X-TARGETDURATION:6", `#EXT-X-MEDIA-SEQUENCE:${from}`];
  if (kinds.includes("a")) lines.push('#EXT-X-DATERANGE:ID="stitched-ad-1",CLASS="twitch-stitched-ad"');
  [...kinds].forEach((kind, offset) => {
    const index = from + offset;
    lines.push(
      `#EXT-X-PROGRAM-DATE-TIME:${new Date(start + index * 2000).toISOString()}`,
      `#EXTINF:2.000,${kind === "l" ? "live" : "Amazon|123"}`, `https://cdn/${source}-${kind}${index}.ts`);
  });
  return lines.concat(upcoming.map((name) => `#EXT-X-TWITCH-PREFETCH:https://cdn/${name}.ts`)).join("\n");
}

const segments = (playlist: string) =>
  playlist.split("\n").filter((line) => line.startsWith("https"))
    .map((line) => line.replace("https://cdn/", "").replace(".ts", ""));

const tag = (name: string, playlist: string) => Number(new RegExp(`^#${name}:(\\d+)$`, "m").exec(playlist)?.[1]);

fixtures<{ master: string[]; quality: string | null }, { names: string[]; picked: string | null }>(
  "playback/variants", (input, expect) => {
    const variants = parseVariants(input.master.join("\n"));
    assert.deepEqual(variants.map((variant) => variant.name), expect.names);
    assert.equal(pickVariant(input.quality, variants, [])?.name ?? null, expect.picked);
  });

fixtures<{ lines: string[] }, unknown>("playback/media", (input, expect) => {
  const readable = (segment: MediaSegment) =>
    ({ ...segment, date: segment.date === null ? null : new Date(segment.date).toISOString() });
  const playlist = parseMedia(input.lines.join("\n"));
  assert.deepEqual(
    { ...playlist, segments: playlist.segments.map(readable), upcoming: playlist.upcoming.map(readable) }, expect);
});

fixtures<{ capacity: number; append: FakePlaylist[] }, unknown>("playback/stitcher", (input, expect) => {
  const stitcher = new PlaylistStitcher(input.capacity);
  for (const playlist of input.append) stitcher.append(parseMedia(text(playlist)).segments, playlist.source);
  const result = stitcher.render();
  assert.deepEqual({
    segments: segments(result), mediaSequence: tag("EXT-X-MEDIA-SEQUENCE", result),
    discontinuitySequence: tag("EXT-X-DISCONTINUITY-SEQUENCE", result),
    targetDuration: tag("EXT-X-TARGETDURATION", result),
    discontinuities: result.split("#EXT-X-DISCONTINUITY\n").length - 1,
  }, expect);
});

interface Step {
  media: Record<string, FakePlaylist>;
  after?: number;
  expire?: boolean;
}

/** Twitch, with the playlist every player type currently gets. */
class FakeTwitch {
  tokens = 0;
  now = start;
  /** The types that were asked for with a login, and the login Twitch accepts. */
  withLogin: string[] = [];
  validLogin = "good";
  private media: Record<string, FakePlaylist> = {};
  private sessions = 0;
  private expired = 0;

  begin(step: Step): void {
    this.media = step.media;
    this.now += (step.after ?? 0) * 1000;
    if (step.expire) this.expired = this.sessions;
  }

  transport: Transport = async (request) => {
    const url = new URL(request.url);
    if (url.host === "gql.twitch.tv") {
      this.tokens += 1;
      const authorization = request.headers?.["Authorization"];
      if (authorization) this.withLogin.push(JSON.parse(request.body!).variables.playerType);
      if (authorization && authorization !== `OAuth ${this.validLogin}`) return { status: 401, body: "{}" };
      const value = JSON.parse(request.body!).variables.playerType;
      return { status: 200, body: JSON.stringify({ data: { streamPlaybackAccessToken: { signature: "s", value } } }) };
    }
    if (url.host === "usher.ttvnw.net") {
      const player = url.searchParams.get("token")!;
      this.sessions += 1;
      const size = player === "autoplay" ? "640x360" : "1920x1080";
      const body = `#EXT-X-STREAM-INF:RESOLUTION=${size},FRAME-RATE=60\nhttps://media/${player}/${this.sessions}`;
      return { status: 200, body };
    }
    const [, player, session] = url.pathname.split("/");
    if (Number(session) <= this.expired) return { status: 403, body: "" };
    const playlist = this.media[player!];
    return playlist ? { status: 200, body: text(playlist) } : { status: 500, body: "" };
  };
}

fixtures<{ lowLatency: boolean; steps: Step[] }, { steps: unknown[]; statuses: string[] }>(
  "playback/live-source", async (input, expect) => {
    const twitch = new FakeTwitch();
    const statuses: PlaybackStatus[] = [];
    const source = new LiveStreamSource({
      sessions: new StreamSessions("x", twitch.transport), quality: null, isLowLatency: input.lowLatency, transport: twitch.transport, now: () => twitch.now,
      onStatus: (status) => statuses.push(status),
    });
    const steps: unknown[] = [];
    for (const step of input.steps) {
      twitch.begin(step);
      const playlist = await source.playlist().then(segments, (error) => {
        if (error instanceof WaitingForAd) return null;
        throw error;
      });
      steps.push({ playlist, tokens: twitch.tokens });
    }
    assert.deepEqual(steps, expect.steps);
    assert.deepEqual(
      statuses.map((status) => ("quality" in status ? `${status.kind} ${status.quality}` : status.kind)),
      expect.statuses);
  });

test("keepsSessionsBetweenStreams", async () => {
  const twitch = new FakeTwitch();
  const store = new StreamSessionStore(twitch.transport, () => null, () => twitch.now);
  await store.sessions("x").variants("popout");
  assert.equal(twitch.tokens, 1);
  twitch.begin({ media: {}, after: 9 * 60 });
  await store.sessions("x").variants("popout");
  assert.equal(twitch.tokens, 1);
  await store.sessions("y").variants("popout");
  assert.equal(twitch.tokens, 2);
  twitch.begin({ media: {}, after: 10 * 60 });
  await store.sessions("x").variants("popout");
  assert.equal(twitch.tokens, 3);
});

test("usesTheLoginOnlyFor360p", async () => {
  const twitch = new FakeTwitch();
  const sessions = new StreamSessions("x", twitch.transport, "good");
  for (const player of [LiveStreamSource.mainPlayer, ...LiveStreamSource.backupPlayers]) await sessions.variants(player);
  assert.deepEqual(twitch.withLogin, ["autoplay"]);
});

test("goesOnWithoutARefusedLogin", async () => {
  const twitch = new FakeTwitch();
  const sessions = new StreamSessions("x", twitch.transport, "bad");
  assert.equal((await sessions.variants("autoplay")).length, 1);
  assert.equal(twitch.tokens, 2);
});

test("opensNewSessionsAfterALogin", async () => {
  const twitch = new FakeTwitch();
  let accessToken: string | null = null;
  const store = new StreamSessionStore(twitch.transport, () => accessToken, () => twitch.now);
  const before = store.sessions("x");
  accessToken = "good";
  assert.notEqual(store.sessions("x"), before);
  assert.equal(store.sessions("x"), store.sessions("x"));
});
