import { checked, HTTPError, url, type Transport } from "./http.ts";
import { parseVariants, type StreamVariant } from "./m3u8.ts";

export type StreamErrorKind = "offline" | "notAvailable" | "videoGone";

export class StreamError extends Error {
  readonly kind: StreamErrorKind;

  constructor(kind: StreamErrorKind) {
    super(kind);
    this.kind = kind;
  }
}

export type Content = { login: string } | { videoID: string };

/** The signed tokens Twitch's video servers ask for. Not part of the public API: this is what its website does. */
export class PlaybackAccess {
  /** The id of Twitch's own website. */
  static readonly clientID = "kimne78kx3ncx6brgo4mv6wki5h1ko";

  private readonly send: Transport;
  private readonly deviceID: string;

  constructor(send: Transport) {
    this.send = send;
    const letters = "abcdefghijklmnopqrstuvwxyz0123456789";
    this.deviceID = Array.from({ length: 32 }, () => letters[Math.floor(Math.random() * letters.length)]).join("");
  }

  /** The address of the master playlist. */
  async masterURL(content: Content, playerType: string, accessToken: string | null = null): Promise<string> {
    const { signature, value } = await this.token(content, playerType, accessToken);
    const query: [string, string][] = [
      ["allow_source", "true"], ["playlist_include_framerate", "true"],
      // Only H.264: every source has it, so the player never has to change codecs around an ad.
      ["supported_codecs", "h264"], ["platform", "web"], ["p", String(Math.floor(Math.random() * 9_999_999) + 1)],
      ["sig", signature], ["token", value],
    ];
    if ("videoID" in content) return url(`https://usher.ttvnw.net/vod/${content.videoID}.m3u8`, query);
    // Announces segments that are still being recorded.
    query.push(["fast_bread", "true"]);
    return url(`https://usher.ttvnw.net/api/channel/hls/${content.login}.m3u8`, query);
  }

  async variants(master: string): Promise<StreamVariant[]> {
    let variants: StreamVariant[];
    try {
      variants = parseVariants(await checked({ url: master }, this.send));
    } catch (error) {
      if (error instanceof HTTPError && error.status === 404) throw new StreamError("offline");
      if (error instanceof HTTPError && error.status === 403) throw new StreamError("notAvailable");
      throw error;
    }
    if (variants.length === 0) throw new StreamError("offline");
    return variants;
  }

  /** The qualities of a past broadcast, best first. Those come without ads. */
  async videoVariants(videoID: string): Promise<StreamVariant[]> {
    try {
      return await this.variants(await this.masterURL({ videoID }, "site"));
    } catch (error) {
      if (error instanceof StreamError && error.kind === "offline") throw new StreamError("videoGone");
      throw error;
    }
  }

  private async token(
    content: Content, playerType: string, accessToken: string | null,
  ): Promise<{ signature: string; value: string }> {
    try {
      return await this.request(content, playerType, accessToken ? { Authorization: `OAuth ${accessToken}` } : {});
    } catch (error) {
      // Without the login it still plays, if perhaps with ads.
      if (!accessToken || !(error instanceof HTTPError) || error.status !== 401) throw error;
      return this.request(content, playerType, {});
    }
  }

  private async request(
    content: Content, playerType: string, headers: Record<string, string>,
  ): Promise<{ signature: string; value: string }> {
    const answer = await checked({
      url: "https://gql.twitch.tv/gql",
      method: "POST",
      headers: {
        "Client-ID": PlaybackAccess.clientID, "X-Device-Id": this.deviceID, "Content-Type": "application/json",
        ...headers,
      },
      body: JSON.stringify({
        operationName: "PlaybackAccessToken",
        variables: {
          isLive: "login" in content, login: "login" in content ? content.login : "",
          isVod: "videoID" in content, vodID: "videoID" in content ? content.videoID : "", playerType,
          platform: playerType === "autoplay" ? "android" : "web",
        },
        extensions: {
          persistedQuery: {
            version: 1, sha256Hash: "ed230aa1e33e07eebb8928504583da78a5173989fadfb1ac94be06a04f3cdbe9",
          },
        },
      }),
    }, this.send);
    const data = JSON.parse(answer).data;
    const token = data?.streamPlaybackAccessToken ?? data?.videoPlaybackAccessToken;
    if (!token) throw new StreamError("offline");
    return token;
  }
}
