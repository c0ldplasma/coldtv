import { segmentEnd, type MediaSegment } from "./m3u8.ts";

interface Entry {
  segment: MediaSegment;
  source: string;
  isDiscontinuity: boolean;
}

/**
 * Builds one continuous live playlist from the ad-free segments of several sources.
 *
 * While Twitch plays an ad in the main stream, the stream itself goes on in a backup source. All of them carry the
 * same wall-clock dates, so the next segment is simply the one that starts where the last one ended. The player
 * only sees a playlist whose sequence numbers always go up, unlike the numbers of the separate sources.
 */
export class PlaylistStitcher {
  private entries: Entry[] = [];
  private sequence = 0;
  private discontinuitySequence = 0;
  private targetDuration = 2;
  private readonly capacity: number;

  constructor(capacity = 15) {
    this.capacity = capacity;
  }

  get isEmpty(): boolean {
    return this.entries.length === 0;
  }

  /** Adds the segments that come after the last one. */
  append(segments: MediaSegment[], source: string): void {
    for (const segment of segments) {
      if (segment.isAd) continue;
      let isDiscontinuity = false;
      const last = this.entries[this.entries.length - 1];
      if (last) {
        if (!this.isNew(segment, last.segment)) continue;
        const end = segmentEnd(last.segment);
        isDiscontinuity =
          segment.isDiscontinuity || last.source !== source || last.segment.map !== segment.map ||
          (end !== null && segment.date !== null && segment.date - end > 500);
      }
      this.entries.push({ segment, source, isDiscontinuity });
      this.targetDuration = Math.max(this.targetDuration, Math.ceil(segment.duration));
    }
    while (this.entries.length > this.capacity) {
      if (this.entries.shift()!.isDiscontinuity) this.discontinuitySequence += 1;
      this.sequence += 1;
    }
  }

  private isNew(segment: MediaSegment, last: MediaSegment): boolean {
    const end = segmentEnd(last);
    if (end !== null && segment.date !== null) return segment.date - end > -500;
    return !this.entries.some((entry) => entry.segment.url === segment.url);
  }

  render(hasEnded = false): string {
    const lines = [
      "#EXTM3U", "#EXT-X-VERSION:6", `#EXT-X-TARGETDURATION:${this.targetDuration}`,
      `#EXT-X-MEDIA-SEQUENCE:${this.sequence}`, `#EXT-X-DISCONTINUITY-SEQUENCE:${this.discontinuitySequence}`,
    ];
    let map: string | null = null;
    for (const { segment, isDiscontinuity } of this.entries) {
      if (isDiscontinuity) lines.push("#EXT-X-DISCONTINUITY");
      if (segment.map !== null && segment.map !== map) lines.push(segment.map);
      map = segment.map;
      if (segment.date !== null) lines.push(`#EXT-X-PROGRAM-DATE-TIME:${new Date(segment.date).toISOString()}`);
      lines.push(`#EXTINF:${segment.duration.toFixed(3)},`, segment.url);
    }
    if (hasEnded) lines.push("#EXT-X-ENDLIST");
    return lines.join("\n") + "\n";
  }
}
