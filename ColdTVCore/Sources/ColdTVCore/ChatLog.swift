import Foundation

/// The messages on screen, and those that wait for the video to catch up with them.
public struct ChatLog: Sendable {
    public private(set) var messages: [ChatMessage] = []
    private var waiting: [(due: Date, event: ChatEvent)] = []
    private let capacity: Int

    public init(capacity: Int = 60) {
        self.capacity = capacity
    }

    public mutating func add(_ event: ChatEvent, now: Date, delay: TimeInterval = 0) {
        waiting.append((now.addingTimeInterval(delay), event))
        // Don't let a very busy chat pile up while the app can't show it.
        if waiting.count > 5000 { waiting.removeFirst(1000) }
    }

    /// Shows what is due. Returns whether anything changed.
    @discardableResult
    public mutating func advance(to now: Date) -> Bool {
        // In order of arrival, also when the delay has just become shorter.
        guard let last = waiting.lastIndex(where: { $0.due <= now }) else { return false }
        for (_, event) in waiting[...last] {
            switch event {
            case .message(let message):
                if !messages.contains(where: { $0.id == message.id }) { messages.append(message) }
            case .clear(let userID): messages.removeAll { userID == nil || $0.userID == userID }
            case .delete(let id): messages.removeAll { $0.id == id }
            }
        }
        waiting.removeSubrange(...last)
        if messages.count > capacity { messages.removeFirst(messages.count - capacity) }
        return true
    }
}
