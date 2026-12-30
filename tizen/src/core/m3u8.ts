/** One quality of a stream, from the master playlist. */
export interface StreamVariant {
  name: string;
  height: number;
  frameRate: number;
  url: string;
}

export interface MediaSegment {
  url: string;
  /** Seconds. */
  duration: number;
  /** Milliseconds since 1970. */
  date: number | null;
  isAd: boolean;
  isDiscontinuity: boolean;
  /** The `#EXT-X-MAP` line that applies to it, for fragmented MP4. */
  map: string | null;
}

export interface MediaPlaylist {
  segments: MediaSegment[];
  /** Segments that are still being recorded, with an assumed length. Their download lasts as long as the recording. */
  upcoming: MediaSegment[];
  hasAds: boolean;
  hasEnded: boolean;
}

export function segmentEnd(segment: MediaSegment): number | null {
  return segment.date === null ? null : segment.date + segment.duration * 1000;
}

export function parseVariants(text: string): StreamVariant[] {
  const lines = split(text);
  const variants: StreamVariant[] = [];
  lines.forEach((line, index) => {
    const url = lines[index + 1];
    if (!line.startsWith("#EXT-X-STREAM-INF:") || !url || url.startsWith("#")) return;
    const attributes = parseAttributes(line);
    // Audio only has no resolution.
    const height = parseInt((attributes["RESOLUTION"] ?? "").split("x")[1] ?? "", 10);
    if (isNaN(height)) return;
    const frameRate = parseFloat(attributes["FRAME-RATE"] ?? "") || 30;
    variants.push({ name: `${height}p${frameRate >= 50 ? Math.round(frameRate) : ""}`, height, frameRate, url });
  });
  return variants.sort((a, b) => b.height - a.height || b.frameRate - a.frameRate);
}

export function parseMedia(text: string): MediaPlaylist {
  // Twitch marks an ad break with a "stitched-ad" date range, and titles only the stream's own segments "live".
  const playlist: MediaPlaylist = { segments: [], upcoming: [], hasAds: text.includes("stitched"), hasEnded: false };
  let duration = 0;
  let title = "";
  let date: number | null = null;
  let isDiscontinuity = false;
  let map: string | null = null;
  const upcoming: string[] = [];
  for (const line of split(text)) {
    if (line.startsWith("#EXTINF:")) {
      const value = line.slice("#EXTINF:".length);
      const comma = value.indexOf(",");
      duration = parseFloat(value) || 0;
      title = comma < 0 ? "" : value.slice(comma + 1);
    } else if (line.startsWith("#EXT-X-PROGRAM-DATE-TIME:")) {
      const time = Date.parse(line.slice("#EXT-X-PROGRAM-DATE-TIME:".length));
      date = isNaN(time) ? null : time;
    } else if (line === "#EXT-X-DISCONTINUITY") {
      isDiscontinuity = true;
    } else if (line.startsWith("#EXT-X-MAP:")) {
      map = line;
    } else if (line.startsWith("#EXT-X-TWITCH-PREFETCH:")) {
      upcoming.push(line.slice("#EXT-X-TWITCH-PREFETCH:".length));
    } else if (line === "#EXT-X-ENDLIST") {
      playlist.hasEnded = true;
    } else if (!line.startsWith("#")) {
      const segment: MediaSegment = {
        url: line, duration, date, isAd: playlist.hasAds && title !== "live", isDiscontinuity, map,
      };
      playlist.segments.push(segment);
      // Without its own date a segment starts where the one before it ends.
      date = segmentEnd(segment);
      isDiscontinuity = false;
      title = "";
    }
  }
  // Around an ad it's unknown whether the next segment is one.
  let last = playlist.segments[playlist.segments.length - 1];
  if (!playlist.hasAds && last && last.date !== null) {
    for (const url of upcoming) {
      last = { ...last, date: segmentEnd(last), url, isDiscontinuity: false };
      playlist.upcoming.push(last);
    }
  }
  return playlist;
}

function split(text: string): string[] {
  return text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== "");
}

function parseAttributes(line: string): Record<string, string> {
  const result: Record<string, string> = {};
  const pattern = /([A-Z0-9-]+)=(?:"([^"]*)"|([^,]*))/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(line))) result[match[1]!] = match[2] ?? match[3] ?? "";
  return result;
}
