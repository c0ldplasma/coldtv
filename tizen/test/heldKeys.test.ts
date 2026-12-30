import assert from "node:assert/strict";
import { test } from "node:test";
import { HeldKeys } from "../src/core/heldKeys.ts";

const wait = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

test("repeated presses without a release are one held button", async () => {
  const released: number[] = [];
  const keys = new HeldKeys((key) => released.push(key));
  assert.deepEqual([keys.press(39), keys.press(39), keys.press(39)], [false, true, true]);
  keys.release(39);
  await wait(90);
  assert.deepEqual(released, [39]);
  assert.equal(keys.press(39), false);
});

test("a release right before each repeated press doesn't count", async () => {
  const released: number[] = [];
  const keys = new HeldKeys((key) => released.push(key));
  assert.equal(keys.press(39), false);
  for (let round = 0; round < 3; round += 1) {
    keys.release(39);
    await wait(10);
    assert.equal(keys.press(39), true);
  }
  assert.deepEqual(released, []);
  keys.release(39);
  await wait(90);
  assert.deepEqual(released, [39]);
});

test("separate presses stay separate", async () => {
  const keys = new HeldKeys(() => {});
  assert.equal(keys.press(39), false);
  keys.release(39);
  await wait(110);
  assert.equal(keys.press(39), false);
  assert.equal(keys.press(37), false);
});

test("a lost release doesn't leave a button held", async () => {
  const released: number[] = [];
  const keys = new HeldKeys((key) => released.push(key));
  keys.press(39);
  keys.press(39);
  await wait(760);
  assert.deepEqual(released, [39]);
  keys.press(13);
  await wait(1050);
  assert.equal(keys.press(13), false);
});
