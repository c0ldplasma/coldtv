interface Entry {
  position: number;
  duration: number;
  watchedAt: number;
}

export const progressCapacity = 500;

/** How far past broadcasts have been watched. Positions are in seconds. */
export class WatchProgress {
  readonly entries: Record<string, Entry>;

  constructor(entries: Record<string, Entry> = {}) {
    this.entries = entries;
  }

  save(id: string, position: number, duration: number, now: number): void {
    if (!isFinite(position) || !isFinite(duration) || duration <= 0) return;
    this.entries[id] = { position, duration, watchedAt: now };
    const ids = Object.keys(this.entries);
    if (ids.length <= progressCapacity) return;
    delete this.entries[ids.reduce((a, b) => (this.entries[b]!.watchedAt < this.entries[a]!.watchedAt ? b : a))];
  }

  /** Where to go on, or null to start from the beginning: when hardly begun, or finished but for the credits. */
  resumePosition(id: string): number | null {
    const entry = this.entries[id];
    return entry && entry.position > 30 && entry.position < entry.duration - 60 ? entry.position : null;
  }

  /** Between 0 and 1. */
  fraction(id: string): number | null {
    const entry = this.entries[id];
    return entry ? Math.min(Math.max(entry.position / entry.duration, 0), 1) : null;
  }
}
