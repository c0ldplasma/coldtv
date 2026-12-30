import { readEach } from "./emotes.ts";
import { checked, HTTPError, url, type Transport } from "./http.ts";
import { clientID, TwitchAuth, type LoginToken } from "./twitchAuth.ts";

export interface Channel {
  id: string;
  login: string;
  name: string;
}

export interface LiveStream {
  channel: Channel;
  title: string;
  game: string;
  viewers: number | null;
  /** Milliseconds since 1970, like all dates here. */
  startedAt: number | null;
  thumbnail: string | null;
  /** The code of the language, like "de". */
  language: string;
}

/** A channel with its picture. */
export interface ChannelInfo {
  channel: Channel;
  avatar: string | null;
}

export interface ChannelProfile extends ChannelInfo {
  description: string;
  followers: number | null;
  /** Null when the channel is offline. */
  stream: LiveStream | null;
}

export interface StreamCategory {
  id: string;
  name: string;
  image: string | null;
}

/** A past broadcast. */
export interface Video {
  id: string;
  title: string;
  createdAt: number | null;
  /** Seconds. */
  duration: number;
  views: number;
  thumbnail: string | null;
}

export class LoginExpired extends Error {}

type Query = [string, string][];

/** Twitch's Helix API as the logged-in user. Renews the access token (valid for about four hours) when needed. */
export class TwitchAPI {
  token: LoginToken;
  private readonly send: Transport;
  private readonly onNewToken: (token: LoginToken) => void;
  private refreshing: Promise<LoginToken> | null = null;

  constructor(token: LoginToken, send: Transport, onNewToken: (token: LoginToken) => void) {
    this.token = token;
    this.send = send;
    this.onNewToken = onNewToken;
  }

  // Streams

  async followedStreams(): Promise<LiveStream[]> {
    let streams: LiveStream[] = [];
    let cursor = "";
    do {
      const query: Query = [["user_id", this.token.userID], ["first", "100"]];
      if (cursor) query.push(["after", cursor]);
      const page = await this.get("streams/followed", query);
      streams = streams.concat(readEach(page.data, readStream));
      cursor = page.pagination?.cursor ?? "";
    } while (cursor);
    return streams;
  }

  /** The most watched streams, of one category or all. */
  async topStreams(languages: string[] = [], categoryID?: string): Promise<LiveStream[]> {
    const query: Query = [["first", "100"]];
    if (categoryID) query.push(["game_id", categoryID]);
    for (const language of languages.slice().sort()) query.push(["language", language]);
    return readEach((await this.get("streams", query)).data, readStream);
  }

  async topCategories(): Promise<StreamCategory[]> {
    return readEach((await this.get("games/top", [["first", "100"]])).data, (body) => ({
      id: body.id, name: body.name, image: image(body.box_art_url, 380, 506),
    }));
  }

  // Channels

  /** Channels by name, those that match best first. */
  async search(text: string): Promise<{ live: LiveStream[]; offline: ChannelInfo[] }> {
    const page = await this.get("search/channels", [["query", text], ["first", "60"]]);
    // Twitch returns them in no useful order.
    const name = text.toLowerCase().replace(/ /g, "");
    const rank = (channel: Channel) => {
      const names = [channel.login, channel.name.toLowerCase()];
      return names.indexOf(name) >= 0 ? 0 : names.some((other) => other.startsWith(name)) ? 1 : 2;
    };
    const found = readEach(page.data, (body) => ({
      channel: readChannel(body.id, body.broadcaster_login, body.display_name), body,
    })).map((entry, index) => ({ ...entry, order: rank(entry.channel) * 1000 + index }))
      .sort((a, b) => a.order - b.order);
    return {
      live: found.filter(({ body }) => body.is_live).map(({ channel, body }) => ({
        channel, title: body.title, game: body.game_name, viewers: null, startedAt: date(body.started_at),
        thumbnail: `https://static-cdn.jtvnw.net/previews-ttv/live_user_${channel.login}-640x360.jpg`,
        language: body.broadcaster_language ?? "",
      })),
      offline: found.filter(({ body }) => !body.is_live)
        .map(({ channel, body }) => ({ channel, avatar: body.thumbnail_url || null })),
    };
  }

  async profile(channel: Channel): Promise<ChannelProfile> {
    const [users, streams, followers] = await Promise.all([
      this.get("users", [["id", channel.id]]),
      this.get("streams", [["user_id", channel.id]]),
      this.get("channels/followers", [["broadcaster_id", channel.id], ["first", "1"]]).catch(() => null),
    ]);
    const user = users.data?.[0];
    return {
      channel, avatar: user?.profile_image_url || null, description: user?.description ?? "",
      followers: followers?.total ?? null, stream: readEach(streams.data, readStream)[0] ?? null,
    };
  }

  async isFollowing(channel: Channel): Promise<boolean> {
    const page = await this.get(
      "channels/followed", [["user_id", this.token.userID], ["broadcaster_id", channel.id]]);
    return page.data.length > 0;
  }

  /** The channel's past broadcasts, newest first. */
  async videos(channel: Channel): Promise<Video[]> {
    const page = await this.get(
      "videos", [["user_id", channel.id], ["type", "archive"], ["sort", "time"], ["first", "100"]]);
    return readEach(page.data, (body) => ({
      id: body.id, title: body.title, createdAt: date(body.created_at), duration: duration(body.duration),
      views: body.view_count, thumbnail: image(body.thumbnail_url, 640, 360),
    }));
  }

  // Chat

  /** Image addresses by `set/version`, as in the `badges` tag of a chat message. */
  async badges(channelID: string): Promise<Record<string, string>> {
    const [global, channel] = await Promise.all([
      this.get("chat/badges/global", []), this.get("chat/badges", [["broadcaster_id", channelID]]),
    ]);
    const badges: Record<string, string> = {};
    // The channel's own sub badges replace the global ones.
    for (const set of global.data.concat(channel.data)) {
      for (const version of set.versions) badges[`${set.set_id}/${version.id}`] = version.image_url_2x;
    }
    return badges;
  }

  async sendMessage(text: string, channelID: string): Promise<void> {
    const page = await this.request("chat/messages", [], {
      broadcaster_id: channelID, sender_id: this.token.userID, message: text,
    });
    const result = page.data?.[0];
    if (result && !result.is_sent) {
      throw new HTTPError(200, result.drop_reason?.message ?? "Twitch did not accept the message");
    }
  }

  // Requests

  private get(path: string, query: Query): Promise<any> {
    return this.request(path, query);
  }

  private async request(path: string, query: Query, json?: unknown): Promise<any> {
    const attempt = (token: LoginToken) => {
      const headers: Record<string, string> = {
        "Client-Id": clientID, Authorization: `Bearer ${token.accessToken}`,
      };
      if (json) headers["Content-Type"] = "application/json";
      return checked({
        url: url(`https://api.twitch.tv/helix/${path}`, query), method: json ? "POST" : "GET", headers,
        body: json ? JSON.stringify(json) : undefined,
      }, this.send);
    };
    const used = this.token;
    try {
      return JSON.parse(await attempt(used));
    } catch (error) {
      if (!(error instanceof HTTPError) || error.status !== 401) throw error;
      return JSON.parse(await attempt(await this.renew(used)));
    }
  }

  /** A refresh token works only once, so requests failing at the same time share one refresh. */
  private renew(old: LoginToken): Promise<LoginToken> {
    if (this.token.accessToken !== old.accessToken) return Promise.resolve(this.token);
    this.refreshing = this.refreshing ?? new TwitchAuth(this.send).refresh(old).then(
      (token) => {
        this.token = token;
        this.refreshing = null;
        this.onNewToken(token);
        return token;
      },
      (error) => {
        this.refreshing = null;
        if (error instanceof HTTPError && (error.status === 400 || error.status === 401)) throw new LoginExpired();
        throw error;
      });
    return this.refreshing;
  }
}

function readChannel(id: unknown, login: unknown, name: unknown): Channel {
  if (typeof id !== "string" || typeof login !== "string" || typeof name !== "string") throw new Error("No channel");
  return { id, login, name };
}

function readStream(body: any): LiveStream {
  return {
    channel: readChannel(body.user_id, body.user_login, body.user_name), title: body.title, game: body.game_name,
    viewers: body.viewer_count, startedAt: date(body.started_at), thumbnail: image(body.thumbnail_url, 640, 360),
    language: body.language ?? "",
  };
}

function date(text: string | null | undefined): number | null {
  const time = Date.parse(text ?? "");
  return isNaN(time) ? null : time;
}

/** Fills in the size, which Twitch writes as `{width}` or `%{width}`. */
function image(template: string, width: number, height: number): string | null {
  return template.replace(/%?\{width\}/g, String(width)).replace(/%?\{height\}/g, String(height)) || null;
}

/** Reads e.g. `6h2m30s`. */
function duration(text: string): number {
  const units: Record<string, number> = { h: 3600, m: 60, s: 1 };
  return (text.match(/\d+[hms]/g) ?? []).reduce((sum, part) => sum + parseInt(part, 10) * units[part.slice(-1)]!, 0);
}
