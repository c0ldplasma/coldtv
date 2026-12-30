import assert from "node:assert/strict";
import { test } from "node:test";
import { onRequestGet } from "../functions/relay.js";
import type { Transport } from "../src/core/http.ts";
import { Relay } from "../src/core/relay.ts";

const qualities = "https://usher.ttvnw.net/api/channel/hls/x.m3u8?token=a%2Bb";
const playlist = "https://euc11.playlist.ttvnw.net/v1/playlist/x.m3u8";

/** Refuses what `refuse` returns a status for (0: no answer), except through the relay. */
function server(refuse: (url: string) => number | null, relayStatus = 200) {
  const log: string[] = [];
  const send: Transport = async ({ url }) => {
    const isRelay = url.startsWith("https://relay/");
    log.push(isRelay ? "relay" : "direct");
    const status = isRelay ? relayStatus : (refuse(url) ?? 200);
    if (status === 0) throw new Error("No connection");
    return { status, body: url };
  };
  return { log, relay: new Relay("https://relay/relay", send) };
}

test("asks directly when that works", async () => {
  const { log, relay } = server(() => null);
  await relay.transport({ url: qualities });
  await relay.transport({ url: playlist });
  assert.deepEqual(log, ["direct", "direct"]);
});

test("remembers per server what has to go through the relay", async () => {
  const { log, relay } = server((url) => (url === qualities ? 0 : null));
  const { body } = await relay.transport({ url: qualities });
  assert.equal(new URL(body).searchParams.get("url"), qualities);
  await relay.transport({ url: qualities });
  await relay.transport({ url: playlist });
  assert.deepEqual(log, ["direct", "relay", "relay", "direct"]);
  assert.deepEqual(relay.relayed, { qualities: true });
});

test("an expired address stays an error and changes nothing", async () => {
  const { relay } = server(() => 403, 403);
  assert.equal((await relay.transport({ url: playlist })).status, 403);
  assert.deepEqual(relay.relayed, {});
});

test("nothing else goes through the relay", async () => {
  const { log, relay } = server(() => 0);
  await assert.rejects(relay.transport({ url: "https://gql.twitch.tv/gql", method: "POST" }));
  assert.deepEqual(log, ["direct"]);
});

test("the relay only reaches the servers it is for", async () => {
  const bad = [
    "http://usher.ttvnw.net/x", "https://usher.ttvnw.net.evil.com/x", "https://evil.com/usher.ttvnw.net",
    "https://usher.ttvnw.net@evil.com/", "https://usher.ttvnw.net:8080/", "http://192.168.178.1/", "file:///etc/passwd",
  ];
  for (const url of bad) {
    const request = new Request(`https://x/relay?url=${encodeURIComponent(url)}`);
    assert.equal((await onRequestGet({ request })).status, 403, url);
  }
  assert.equal((await onRequestGet({ request: new Request("https://x/relay") })).status, 400);
});
