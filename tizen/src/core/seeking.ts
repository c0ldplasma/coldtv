import { checked, type Transport } from "./http.ts";
import { PlaybackAccess } from "./playbackAccess.ts";

/**
 * How fast a held button moves through a video, in seconds of video per second. Starts slow enough to stop within a
 * minute, and after three seconds would get through all of it in twelve.
 */
export function seekSpeed(held: number, length: number): number {
  const slowest = 30;
  const fastest = Math.max(length / 12, 2 * slowest);
  return slowest * Math.pow(fastest / slowest, Math.min(Math.max(held, 0) / 3, 1));
}

/** Small pictures of a past broadcast at regular times, several on each image. */
export interface SeekPreviews {
  /** Seconds between two pictures. */
  interval: number;
  count: number;
  columns: number;
  rows: number;
  images: string[];
}

export interface SeekPreview {
  image: string;
  column: number;
  row: number;
}

export function previewAt(previews: SeekPreviews, seconds: number): SeekPreview | null {
  const index = Math.min(Math.max(Math.floor(seconds / previews.interval), 0), previews.count - 1);
  const perImage = previews.columns * previews.rows;
  const image = previews.images[Math.floor(index / perImage)];
  if (!image) return null;
  return { image, column: index % previews.columns, row: Math.floor((index % perImage) / previews.columns) };
}

/** Null when there are none, as while the broadcast is still running. Not part of the public API, like the playlists. */
export async function loadSeekPreviews(videoID: string, send: Transport): Promise<SeekPreviews | null> {
  try {
    const answer = JSON.parse(await checked({
      url: "https://gql.twitch.tv/gql", method: "POST",
      headers: { "Client-ID": PlaybackAccess.clientID, "Content-Type": "application/json" },
      body: JSON.stringify({ query: "query($id: ID!) { video(id: $id) { seekPreviewsURL } }", variables: { id: videoID } }),
    }, send));
    const address: string = answer.data.video.seekPreviewsURL;
    const boards: any[] = JSON.parse(await checked({ url: address }, send));
    const board = boards.find(({ quality }) => quality === "high") ?? boards[0];
    const folder = address.slice(0, address.lastIndexOf("/") + 1);
    if (!(board.interval > 0 && board.count > 0 && board.cols > 0 && board.rows > 0)) return null;
    return {
      interval: board.interval, count: board.count, columns: board.cols, rows: board.rows,
      images: board.images.map((name: string) => folder + name),
    };
  } catch {
    return null;
  }
}
