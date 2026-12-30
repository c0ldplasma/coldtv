import { checked, type Transport } from "./http.ts";

export interface Emote {
  name: string;
  url: string;
  /** Drawn on top of the emote before it. */
  isOverlay: boolean;
}

export function twitchEmote(id: string, name: string): Emote {
  return { name, url: `https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/2.0`, isOverlay: false };
}

/** Reads every element that can be read, so one odd emote doesn't lose all the others. */
export function readEach<T>(list: unknown, read: (element: any) => T | null): T[] {
  const result: T[] = [];
  for (const element of Array.isArray(list) ? list : []) {
    try {
      const value = read(element);
      if (value !== null) result.push(value);
    } catch {
      // Skipped.
    }
  }
  return result;
}

function text(value: unknown): string {
  if (typeof value !== "string") throw new Error("Not a text");
  return value;
}

function sevenTV(set: any): Emote[] {
  return readEach(set?.emotes, (entry) => {
    const names: string[] = entry.data.host.files.map((file: any) => text(file.name));
    const file = names.indexOf("2x.webp") >= 0 ? "2x.webp" : names.find((name) => !name.endsWith("avif"));
    if (!file) return null;
    // The emote's own zero-width flag, or that of its entry in the set.
    const isOverlay = (entry.data.flags & (1 << 8)) !== 0 || (entry.flags & 1) !== 0;
    return { name: text(entry.name), url: `https:${text(entry.data.host.url)}/${file}`, isOverlay };
  });
}

const betterTTVOverlays = [
  "SoSnowy", "IceCold", "SantaHat", "TopHat", "ReinDeer", "CandyCane", "cvMask", "cvHazmat",
];

function betterTTV(list: unknown): Emote[] {
  return readEach(list, ({ id, code }) => ({
    name: text(code), url: `https://cdn.betterttv.net/emote/${text(id)}/2x`,
    isOverlay: betterTTVOverlays.indexOf(code) >= 0,
  }));
}

function frankerFaceZ(body: any): Emote[] {
  let emotes: Emote[] = [];
  for (const id of Object.keys(body.sets)) {
    emotes = emotes.concat(readEach(body.sets[id].emoticons, (item) => {
      // Hidden modifiers are effects on another emote (flip, grow, …), which aren't supported.
      if (item.modifier && (item.modifier_flags ?? 0) & 1) return null;
      const url = item.urls["2"] ?? item.urls["1"];
      return url ? { name: text(item.name), url, isOverlay: Boolean(item.modifier) } : null;
    }));
  }
  return emotes;
}

export const emoteServices: Record<string, (body: any) => Emote[]> = {
  "7tvGlobal": sevenTV,
  "7tvChannel": (body) => sevenTV(body.emote_set),
  bttvGlobal: betterTTV,
  bttvChannel: (body) => betterTTV(body.channelEmotes).concat(betterTTV(body.sharedEmotes)),
  ffz: frankerFaceZ,
};

/** Loads 7TV, BetterTTV and FrankerFaceZ, by name. A service that fails is left out. */
export async function loadEmotes(channelID: string, send: Transport): Promise<Record<string, Emote>> {
  const sources: [string, string][] = [
    // Later ones win: channel emotes over global ones, 7TV over the others.
    ["https://api.frankerfacez.com/v1/set/global", "ffz"],
    ["https://api.betterttv.net/3/cached/emotes/global", "bttvGlobal"],
    ["https://7tv.io/v3/emote-sets/global", "7tvGlobal"],
    [`https://api.frankerfacez.com/v1/room/id/${channelID}`, "ffz"],
    [`https://api.betterttv.net/3/cached/users/twitch/${channelID}`, "bttvChannel"],
    [`https://7tv.io/v3/users/twitch/${channelID}`, "7tvChannel"],
  ];
  const lists = await Promise.all(sources.map(async ([url, service]) => {
    try {
      return emoteServices[service]!(JSON.parse(await checked({ url }, send)));
    } catch {
      return [];
    }
  }));
  // Without a prototype, so that a word like "constructor" isn't taken for an emote.
  const emotes: Record<string, Emote> = Object.create(null);
  for (const list of lists) for (const emote of list) emotes[emote.name] = emote;
  return emotes;
}
