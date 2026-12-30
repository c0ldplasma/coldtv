import { twitchEmote, type Emote } from "./emotes.ts";
import type { IRCMessage } from "./ircMessage.ts";

/** An emote comes with those drawn on top of it. */
export type ChatToken = { text: string } | { mention: string } | { emote: Emote[] };

export interface ChatMessage {
  id: string;
  userID: string;
  author: string;
  /** The author's name color, `#RRGGBB`, light enough for a dark background. */
  color: string;
  /** Image addresses. */
  badges: string[];
  tokens: ChatToken[];
  /** Written with `/me`. */
  isAction: boolean;
  replyTo: string | null;
  /** What Twitch announces with or instead of a message, like a sub or a raid. */
  notice: string | null;
  /** Milliseconds since 1970. */
  sentAt: number | null;
}

export type ChatEvent =
  | { message: ChatMessage }
  /** A timeout or ban, or with null all messages. */
  | { clear: string | null }
  | { delete: string };

/** What messages need to be drawn: the channel's badges and emotes, and the viewer's own name for mentions. */
export interface ChatAssets {
  emotes: Record<string, Emote>;
  badges: Record<string, string>;
  ownLogin: string;
}

export function parseChatEvent(line: IRCMessage, assets: ChatAssets): ChatEvent | null {
  switch (line.command) {
    case "PRIVMSG":
    case "USERNOTICE": {
      const message = parseMessage(line, assets);
      return message && { message };
    }
    case "CLEARCHAT":
      return { clear: line.tags["target-user-id"] ?? null };
    case "CLEARMSG": {
      const id = line.tags["target-msg-id"];
      return id === undefined ? null : { delete: id };
    }
    default:
      return null;
  }
}

function parseMessage({ tags, prefix, parameters }: IRCMessage, assets: ChatAssets): ChatMessage | null {
  const id = tags["id"];
  if (id === undefined) return null;
  const action = /^\u0001ACTION \u0001*([^\u0001]*)/.exec(parameters[1] ?? "");
  const text = action ? action[1]! : (parameters[1] ?? "");

  const replyTo = tags["reply-parent-display-name"] || null;
  let tokens = parseTokens(text, tags["emotes"] ?? "", assets);
  // A reply starts with the name it answers, which is shown above the message already.
  const first = tokens[0];
  if (replyTo && first && ("mention" in first || ("text" in first && first.text.startsWith("@")))) {
    tokens = tokens.slice(1);
  }

  const login = tags["login"] ?? (prefix ?? "").split("!")[0]!;
  const name = tags["display-name"] || login;
  const sentAt = parseFloat(tags["tmi-sent-ts"] ?? "");
  return {
    id, userID: tags["user-id"] ?? "",
    // Names in e.g. Japanese don't tell who it is without the login.
    author: name.toLowerCase() === login.toLowerCase() || !login ? name : `${name} (${login})`,
    color: readableColor(tags["color"] ?? "", login),
    badges: (tags["badges"] ?? "").split(",").map((badge) => assets.badges[badge]!).filter(Boolean),
    tokens, isAction: action !== null, replyTo, notice: tags["system-msg"] || null,
    sentAt: isNaN(sentAt) ? null : sentAt,
  };
}

export function parseTokens(text: string, emoteTag: string, assets: ChatAssets): ChatToken[] {
  // Twitch counts emote positions in Unicode scalars, as Array.from does.
  const scalars = Array.from(text);
  const twitchEmotes: Record<number, { end: number; id: string }> = {};
  for (const part of emoteTag.split("/")) {
    const colon = part.indexOf(":");
    if (colon < 0) continue;
    for (const range of part.slice(colon + 1).split(",")) {
      const [start, end] = range.split("-").map(Number);
      if (start === undefined || end === undefined || !(start <= end && end < scalars.length)) continue;
      twitchEmotes[start] = { end, id: part.slice(0, colon) };
    }
  }

  const tokens: ChatToken[] = [];
  let word = "";
  const add = (emote: Emote) => {
    const last = tokens[tokens.length - 1];
    if (emote.isOverlay && last && "emote" in last) last.emote.push(emote);
    else tokens.push({ emote: [emote] });
  };
  const endWord = () => {
    // Some clients add invisible tag characters to get around the duplicate message check.
    const text = word.replace(/\u{E0000}/gu, "");
    word = "";
    if (!text) return;
    const emote = assets.emotes[text];
    if (emote) add(emote);
    else if (assets.ownLogin && text.toLowerCase().replace(/^[@,.!?:]+|[@,.!?:]+$/g, "") === assets.ownLogin) {
      tokens.push({ mention: text });
    } else tokens.push({ text });
  };

  let index = 0;
  while (index < scalars.length) {
    const emote = twitchEmotes[index];
    if (emote) {
      endWord();
      add(twitchEmote(emote.id, scalars.slice(index, emote.end + 1).join("")));
      index = emote.end + 1;
      continue;
    }
    if (scalars[index] === " ") endWord();
    else word += scalars[index];
    index += 1;
  }
  endWord();
  return tokens;
}

/** Twitch's default name colors, for users who haven't chosen one. */
const defaultColors = [
  0xff7f50, 0x9acd32, 0xff4500, 0x2e8b57, 0xdaa520, 0xd2691e, 0x5f9ea0, 0x1e90ff, 0xff69b4, 0x8a2be2, 0x00ff7f,
];

function readableColor(hex: string, name: string): string {
  const sum = Array.from(name).reduce((sum, character) => sum + character.codePointAt(0)!, 0);
  const chosen = /^#[0-9a-f]{1,6}$/i.test(hex) ? parseInt(hex.slice(1), 16) : defaultColors[sum % defaultColors.length]!;
  let channels = [16, 8, 0].map((shift) => (chosen >> shift) & 0xff);
  // Mix in white until the color stands out from the dark chat.
  while (0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]! < 115) {
    channels = channels.map((channel) => channel + (255 - channel) * 0.1);
  }
  const number = channels.reduce((sum, channel) => sum * 256 + Math.round(channel), 1);
  return `#${number.toString(16).slice(1).toUpperCase()}`;
}
