import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSeekPreviews, previewAt, seekSpeed } from "../src/core/seeking.ts";
import type { Transport } from "../src/core/http.ts";

test("a held button gets faster with the length of the video", () => {
  const through = (length: number) => {
    let position = 0;
    let held = 0;
    for (; position < length; held += 0.05) position += seekSpeed(held, length) * 0.05;
    return held;
  };
  assert.equal(seekSpeed(0, 21_600), 30);
  assert.equal(seekSpeed(3, 21_600), 1800);
  assert.equal(seekSpeed(60, 21_600), 1800);
  // Six hours or half an hour, it takes about as long.
  assert.ok(through(21_600) > 12 && through(21_600) < 16);
  assert.ok(through(1800) > 12 && through(1800) < 16);
  // Letting go right away doesn't jump far.
  assert.ok(seekSpeed(0.5, 21_600) < 75);
});

const previews = { interval: 100, count: 200, columns: 5, rows: 10, images: ["a", "b", "c", "d"] };

test("finds the picture for a time", () => {
  assert.deepEqual(previewAt(previews, 0), { image: "a", column: 0, row: 0 });
  assert.deepEqual(previewAt(previews, 799), { image: "a", column: 2, row: 1 });
  assert.deepEqual(previewAt(previews, 5000), { image: "b", column: 0, row: 0 });
  assert.deepEqual(previewAt(previews, 1e6), { image: "d", column: 4, row: 9 });
  assert.equal(previewAt({ ...previews, images: [] }, 0), null);
});

test("reads Twitch's previews, or does without", async () => {
  const board = { count: 200, width: 220, rows: 10, images: ["9-high-0.jpg"], interval: 139, quality: "high", cols: 5 };
  const send = (status: number): Transport => async ({ url }) => url.includes("gql")
    ? { status: 200, body: JSON.stringify({ data: { video: { seekPreviewsURL: "https://cdn/x/9-info.json" } } }) }
    : { status, body: JSON.stringify([{ ...board, quality: "low" }, board]) };
  assert.deepEqual(await loadSeekPreviews("9", send(200)), {
    interval: 139, count: 200, columns: 5, rows: 10, images: ["https://cdn/x/9-high-0.jpg"],
  });
  assert.equal(await loadSeekPreviews("9", send(403)), null);
});
