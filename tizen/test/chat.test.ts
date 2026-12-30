import assert from "node:assert/strict";
import { chatBackgrounds, chatHeights, chatPositions, nextAfter } from "../src/core/chatLayout.ts";
import { ChatLog } from "../src/core/chatLog.ts";
import { parseChatEvent, parseTokens, type ChatAssets, type ChatEvent, type ChatToken } from "../src/core/chatMessage.ts";
import { emoteServices } from "../src/core/emotes.ts";
import { parseIRC } from "../src/core/ircMessage.ts";
import { fixtures } from "./fixtures.ts";

/** The channel all cases in Spec/chat are in. */
const assets: ChatAssets = {
  emotes: {
    Kappa: { name: "Kappa", url: "https://e/kappa", isOverlay: false },
    TopHat: { name: "TopHat", url: "https://e/hat", isOverlay: true },
  },
  badges: { "subscriber/3": "https://b/3" }, ownLogin: "coldfan",
};

const readable = (tokens: ChatToken[]) =>
  tokens.map((token) => ("emote" in token ? { emote: token.emote.map(({ url }) => url) } : token));

fixtures<string, unknown>("chat/irc", (input, expect) => assert.deepEqual(parseIRC(input), expect));

fixtures<{ text: string; emotes: string }, unknown>("chat/tokens", (input, expect) => {
  assert.deepEqual(readable(parseTokens(input.text, input.emotes, assets)), expect);
});

fixtures<string, unknown>("chat/message", (input, expect) => {
  const event = parseChatEvent(parseIRC(input)!, assets);
  if (!event || !("message" in event)) return assert.equal(null, expect);
  const { id, userID, tokens, ...message } = event.message;
  assert.deepEqual({ ...message, tokens: readable(tokens) }, expect);
});

type LogEvent = { message: string; user: string } | { clear: string | null } | { delete: string };

fixtures<{ capacity: number; steps: { at: number; event?: LogEvent; delay?: number }[] }, string[][]>(
  "chat/log", ({ capacity, steps }, expect) => {
    const log = new ChatLog(capacity);
    const shown: string[][] = [];
    for (const { at, event, delay = 0 } of steps) {
      if (!event) {
        log.advance(at * 1000);
        shown.push(log.messages.map(({ id }) => id));
        continue;
      }
      const real: ChatEvent = "message" in event
        ? parseChatEvent(parseIRC(`@id=${event.message};user-id=${event.user} :x!x@x PRIVMSG #c :t`)!, assets)! : event;
      log.add(real, at * 1000, delay * 1000);
    }
    assert.deepEqual(shown, expect);
  });

fixtures<{ service: string; body: unknown }, unknown>("chat/emotes", (input, expect) => {
  assert.deepEqual(emoteServices[input.service]!(input.body), expect);
});

fixtures<{ list: string; after: unknown }, unknown>("chat/layout", (input, expect) => {
  const lists: Record<string, readonly unknown[]> =
    { positions: chatPositions, heights: chatHeights, backgrounds: chatBackgrounds };
  assert.equal(nextAfter(lists[input.list]!, input.after), expect);
});
