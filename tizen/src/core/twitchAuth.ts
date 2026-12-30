import { checked, HTTPError, type Transport } from "./http.ts";

export interface LoginToken {
  accessToken: string;
  refreshToken: string;
  userID: string;
  login: string;
}

export interface DeviceCode {
  deviceCode: string;
  userCode: string;
  verificationURL: string;
  /** Seconds. */
  expiresIn: number;
  interval: number;
}

/** The user hasn't confirmed the login in time. */
export class CodeExpired extends Error {}

/**
 * Twitch's own TV app: for video, Twitch only accepts logins of its own apps. They don't expire, and can't be renewed.
 *
 * Should Twitch stop this, ColdChat's id still works for everything but the 360p streams without ads, and renews itself:
 * y05nqtxmuntv88n98uhfz4sfpr0u17. Everyone has to log in again after a change.
 */
export const clientID = "ue6666qo983tsx6so1t0vnawi233wa";
const scopes = "user:read:follows user:write:chat";

/** Twitch's device code login: the TV shows a code, the user confirms it on a phone or computer. */
export class TwitchAuth {
  private readonly send: Transport;

  constructor(send: Transport) {
    this.send = send;
  }

  async requestCode(): Promise<DeviceCode> {
    const body = await JSON.parse(await this.post("device", { client_id: clientID, scopes }));
    return {
      deviceCode: body.device_code, userCode: body.user_code,
      // For the TV app, Twitch leaves the code out of its own address, and it would have to be typed after scanning.
      verificationURL: `https://www.twitch.tv/activate?device-code=${encodeURIComponent(body.user_code)}`,
      expiresIn: body.expires_in, interval: body.interval,
    };
  }

  /** Waits until the user has confirmed the code, or returns null when `isCancelled`. */
  async waitForLogin(code: DeviceCode, isCancelled: () => boolean): Promise<LoginToken | null> {
    const deadline = Date.now() + code.expiresIn * 1000;
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, Math.max(code.interval, 1) * 1000));
      if (isCancelled()) return null;
      const token = await this.poll(code);
      if (token) return token;
      if (Date.now() > deadline) throw new CodeExpired();
    }
  }

  /** The token, or null while the user hasn't confirmed yet. */
  async poll(code: DeviceCode): Promise<LoginToken | null> {
    try {
      return await this.token({
        client_id: clientID, scopes, device_code: code.deviceCode,
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      });
    } catch (error) {
      // Neither is a lost connection a reason to give up.
      if (!(error instanceof HTTPError) || error.reason === "authorization_pending") return null;
      throw error;
    }
  }

  refresh(token: LoginToken): Promise<LoginToken> {
    return this.token({
      client_id: clientID, grant_type: "refresh_token", refresh_token: token.refreshToken,
    }, token);
  }

  /** Makes the login useless, for when it's no longer needed. */
  async revoke(token: LoginToken): Promise<void> {
    await this.post("revoke", { client_id: clientID, token: token.accessToken });
  }

  private async token(fields: Record<string, string>, knownUser?: LoginToken): Promise<LoginToken> {
    const { access_token: accessToken, refresh_token: refreshToken } = JSON.parse(await this.post("token", fields));
    // A refresh token works once, so the new one must be kept even if a follow-up request would fail.
    if (knownUser) return { ...knownUser, accessToken, refreshToken };
    const user = JSON.parse(await checked({
      url: "https://id.twitch.tv/oauth2/validate", headers: { Authorization: `OAuth ${accessToken}` },
    }, this.send));
    return { accessToken, refreshToken, userID: user.user_id, login: user.login };
  }

  private async post(path: string, fields: Record<string, string>): Promise<string> {
    return checked({
      url: `https://id.twitch.tv/oauth2/${path}`, method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: Object.keys(fields).map((name) => `${name}=${encodeURIComponent(fields[name]!)}`).join("&"),
    }, this.send);
  }
}
