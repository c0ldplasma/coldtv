import { canCopyVideo, glassMode, supportsBackdrop } from "./glass.ts";
import { relay, type LivePlayer } from "./livePlayer.ts";

export function setScreenSaver(isOn: boolean): void {
  try {
    const common = window.webapis?.appcommon;
    const states = common?.AppCommonScreenSaverState;
    if (common && states) common.setScreenSaver(isOn ? states.SCREEN_SAVER_ON : states.SCREEN_SAVER_OFF);
  } catch {
    // The picture may dim, nothing more.
  }
}

let model: string | null = null;

function tvModel(): string {
  if (model === null) {
    try {
      model = window.webapis?.productinfo?.getRealModel() ?? "–";
    } catch {
      // Needs a permission on some TVs.
      model = "–";
    }
  }
  return model;
}

/** Everything worth knowing from a TV that can't be debugged from here. For a photo, so in English only. */
export function describe(video: HTMLVideoElement, player: LivePlayer): string {
  const old = video as unknown as { webkitDecodedFrameCount?: number; webkitDroppedFrameCount?: number };
  const frames = "getVideoPlaybackQuality" in video ? video.getVideoPlaybackQuality() : null;
  const total = frames?.totalVideoFrames ?? old.webkitDecodedFrameCount ?? 0;
  const dropped = frames?.droppedVideoFrames ?? old.webkitDroppedFrameCount ?? 0;
  const end = video.buffered.length > 0 ? video.buffered.end(video.buffered.length - 1) : video.currentTime;
  const { status } = player;
  return [
    `App        ${window.ColdTVShell?.version ?? "–"}`,
    `TV         ${tvModel()} · Tizen ${/Tizen ([\d.]+)/.exec(navigator.userAgent)?.[1] ?? "–"}`,
    `Glass      ${glassMode} · backdrop ${supportsBackdrop ? "yes" : "no"} · copy video ${
      canCopyVideo === null ? "?" : canCopyVideo ? "yes" : "no"}`,
    `Video      ${video.videoWidth}×${video.videoHeight} · ${dropped} of ${total} frames dropped`,
    `Source     ${status ? status.kind + ("quality" in status ? ` ${status.quality}` : "") : "–"}`,
    `Relay      ${Object.keys(relay.relayed).join(", ") || "not needed"}`,
    `Latency    ${player.latency?.toFixed(1) ?? "–"} s · buffer ${(end - video.currentTime).toFixed(1)} s`,
    `Stalls     ${player.stalls} · restarts ${player.restarts}`,
    `Problem    ${(player.lastProblem || "–").slice(0, 70)}`,
  ].join("\n");
}
