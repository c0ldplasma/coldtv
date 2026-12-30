import assert from "node:assert/strict";
import { test } from "node:test";
import { HTTPError, type Transport } from "../src/core/http.ts";
import { LiveTracker } from "../src/core/liveTracker.ts";
import { inLanguages, readSelection, selectionText } from "../src/core/streamLanguage.ts";
import { LoginExpired, TwitchAPI, type LiveStream } from "../src/core/twitchAPI.ts";
import { TwitchAuth, type LoginToken } from "../src/core/twitchAuth.ts";
import { progressCapacity, WatchProgress } from "../src/core/watchProgress.ts";
import { fixtures } from "./fixtures.ts";

class Server {
  refreshes = 0;
  refreshStatus = 200;
  urls: string[] = [];
  saved: LoginToken[] = [];
  private readonly data: unknown;

  /** `data` is what every request gets, instead of two pages with one stream each. */
  constructor(data?: unknown) {
    this.data = data;
  }

  get api(): TwitchAPI {
    return new TwitchAPI(
      { accessToken: "old", refreshToken: "r1", userID: "7", login: "me" }, this.transport,
      (token) => this.saved.push(token));
  }

  transport: Transport = async ({ url, headers, body }) => {
    await new Promise((resolve) => setTimeout(resolve, 1));
    const answer = (status: number, body: unknown) => ({ status, body: JSON.stringify(body) });
    if (url.startsWith("https://id.twitch.tv/oauth2/token")) {
      if (body!.includes("device_code=")) return answer(400, { status: 400, message: "authorization_pending" });
      this.refreshes += 1;
      return answer(this.refreshStatus, { access_token: "new", refresh_token: "r2", message: "Invalid refresh token" });
    }
    if (headers?.["Authorization"] !== "Bearer new") return answer(401, { status: 401, message: "Invalid OAuth token" });
    if (url.includes("chat/messages")) {
      return answer(200, { data: [{ is_sent: false, drop_reason: { code: "x", message: "Slow down" } }] });
    }
    this.urls.push(url);
    if (this.data) return answer(200, { data: this.data });
    const isSecond = url.includes("after=");
    const stream = {
      user_id: "1", user_login: "a", user_name: "A", game_name: "G", title: "T", viewer_count: 1,
      started_at: "2026-12-29T20:00:00Z", thumbnail_url: "https://t/{width}x{height}.jpg", language: isSecond ? "de" : "en",
    };
    return answer(200, { data: [stream], pagination: { cursor: isSecond || !url.includes("followed") ? "" : "x" } });
  };
}

test("refreshesOnceForParallelRequests", async () => {
  const server = new Server();
  const { api } = server;
  const [first, second] = await Promise.all([api.followedStreams(), api.topStreams()]);
  assert.equal(first.length, 2);
  assert.equal(second[0]?.thumbnail, "https://t/640x360.jpg");
  assert.equal(server.refreshes, 1);
  const token = { accessToken: "new", refreshToken: "r2", userID: "7", login: "me" };
  assert.deepEqual(api.token, token);
  assert.deepEqual(server.saved, [token]);
});

test("asksForTheSelectedLanguages", async () => {
  const server = new Server();
  await server.api.topStreams(["en", "de"], "5");
  assert.ok(server.urls[0]!.endsWith("first=100&game_id=5&language=de&language=en"));
});

test("reportsAnExpiredLogin", async () => {
  const server = new Server();
  server.refreshStatus = 400;
  await assert.rejects(server.api.topStreams(), LoginExpired);
});

test("reportsADroppedMessage", async () => {
  await assert.rejects(
    new Server().api.sendMessage("hi", "1"), (error) => error instanceof HTTPError && error.reason === "Slow down");
});

test("putsTheCodeIntoTheAddress", async () => {
  const body = {
    device_code: "d", user_code: "ABCD", verification_uri: "https://www.twitch.tv/activate", expires_in: 60, interval: 1,
  };
  const code = await new TwitchAuth(async () => ({ status: 200, body: JSON.stringify(body) })).requestCode();
  assert.equal(code.verificationURL, "https://www.twitch.tv/activate?device-code=ABCD");
});

test("keepsWaitingWhileTheCodeIsUnconfirmed", async () => {
  const code = { deviceCode: "d", userCode: "U", verificationURL: "https://t", expiresIn: 60, interval: 1 };
  assert.equal(await new TwitchAuth(new Server().transport).poll(code), null);
});

test("forgetsTheOldestVideos", () => {
  const progress = new WatchProgress();
  for (let id = 0; id <= progressCapacity; id += 1) progress.save(String(id), 40, 200, id);
  assert.equal(progress.fraction("0"), null);
  assert.notEqual(progress.fraction("1"), null);
});

fixtures<{ text: string; data: unknown }, { live: string[]; offline: string[] }>("twitch/search", async (input, expect) => {
  const { live, offline } = await new Server(input.data).api.search(input.text);
  assert.deepEqual(live.map(({ channel }) => channel.login), expect.live);
  assert.deepEqual(offline.map(({ channel }) => channel.login), expect.offline);
});

fixtures("twitch/videos", async (input, expect) => {
  const [video] = await new Server([input]).api.videos({ id: "1", login: "a", name: "A" });
  assert.deepEqual(video, expect);
});

const stream = (id: string, startedAt: number | null, language = ""): LiveStream => ({
  channel: { id, login: id, name: id }, title: "", game: "", viewers: 1, startedAt, thumbnail: null, language,
});

fixtures<{ steps: { at: number; live: { id: string; startedAt: number | null }[] }[] }, string[][]>(
  "twitch/live-tracker", ({ steps }, expect) => {
    const tracker = new LiveTracker();
    const news = steps.map(({ at, live }) => {
      const streams = live.map(({ id, startedAt }) => stream(id, startedAt === null ? null : startedAt * 1000));
      return tracker.update(streams, at * 1000).map(({ channel }) => channel.id);
    });
    assert.deepEqual(news, expect);
  });

fixtures<{ saves: { id: string; position: number; duration: number }[]; id: string }, unknown>(
  "twitch/watch-progress", ({ saves, id }, expect) => {
    const progress = new WatchProgress();
    for (const save of saves) progress.save(save.id, save.position, save.duration, 0);
    const fraction = progress.fraction(id);
    assert.deepEqual(
      { resume: progress.resumePosition(id), fraction: fraction === null ? null : Math.round(fraction * 1e4) / 1e4 },
      expect);
  });

fixtures<{ setting: string; streams: string[] }, unknown>("twitch/languages", ({ setting, streams }, expect) => {
  const selection = readSelection(setting);
  const shown = inLanguages(streams.map((language) => stream(language, null, language)), selection);
  assert.deepEqual({ setting: selectionText(selection), streams: shown.map(({ language }) => language) }, expect);
});
