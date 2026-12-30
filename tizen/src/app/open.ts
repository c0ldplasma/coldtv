import type { Channel, LiveStream, Video } from "../core/twitchAPI.ts";
import { channelScreen } from "./channel.ts";
import { playerScreen } from "./player.ts";
import { openScreen } from "./screens.ts";
import { videoScreen } from "./video.ts";

export function openStream(stream: LiveStream): void {
  openScreen(playerScreen(stream));
}

/** `isWatchingLive`: opened from the channel's running stream, to which "Watch live" then goes back. */
export function openChannel(channel: Channel, isWatchingLive = false): void {
  openScreen(channelScreen(channel, isWatchingLive));
}

export function openVideo(video: Video, fromStart: boolean): void {
  openScreen(videoScreen(video, fromStart));
}
