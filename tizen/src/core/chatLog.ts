import type { ChatEvent, ChatMessage } from "./chatMessage.ts";

/** The messages on screen, and those that wait for the video to catch up with them. Times are in milliseconds. */
export class ChatLog {
  messages: ChatMessage[] = [];
  private waiting: { due: number; event: ChatEvent }[] = [];
  private readonly capacity: number;

  constructor(capacity = 60) {
    this.capacity = capacity;
  }

  add(event: ChatEvent, now: number, delay = 0): void {
    this.waiting.push({ due: now + delay, event });
    // Don't let a very busy chat pile up while the app can't show it.
    if (this.waiting.length > 5000) this.waiting.splice(0, 1000);
  }

  /** Shows what is due. Returns whether anything changed. */
  advance(now: number): boolean {
    // In order of arrival, also when the delay has just become shorter.
    let count = this.waiting.length;
    while (count > 0 && this.waiting[count - 1]!.due > now) count -= 1;
    if (count === 0) return false;
    for (const { event } of this.waiting.splice(0, count)) {
      if ("message" in event) {
        const { message } = event;
        if (!this.messages.some(({ id }) => id === message.id)) this.messages.push(message);
      } else if ("clear" in event) {
        this.messages = this.messages.filter(({ userID }) => event.clear !== null && userID !== event.clear);
      } else {
        this.messages = this.messages.filter(({ id }) => id !== event.delete);
      }
    }
    if (this.messages.length > this.capacity) this.messages.splice(0, this.messages.length - this.capacity);
    return true;
  }
}
