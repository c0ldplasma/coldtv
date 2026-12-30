import Foundation

/// How far past broadcasts have been watched.
public struct WatchProgress: Codable, Equatable, Sendable {
    struct Entry: Codable, Equatable {
        var position: TimeInterval
        var duration: TimeInterval
        var watchedAt: Date
    }

    var entries: [String: Entry] = [:]
    static let capacity = 500

    public init() {}

    public mutating func save(_ id: String, position: TimeInterval, duration: TimeInterval, now: Date) {
        guard position.isFinite, duration.isFinite, duration > 0 else { return }
        entries[id] = Entry(position: position, duration: duration, watchedAt: now)
        if entries.count > Self.capacity, let oldest = entries.min(by: { $0.value.watchedAt < $1.value.watchedAt }) {
            entries[oldest.key] = nil
        }
    }

    /// Where to go on, or nil to start from the beginning: when hardly begun, or finished but for the credits.
    public func resumePosition(_ id: String) -> TimeInterval? {
        guard let entry = entries[id], entry.position > 30, entry.position < entry.duration - 60 else { return nil }
        return entry.position
    }

    /// Between 0 and 1.
    public func fraction(_ id: String) -> Double? {
        entries[id].map { min(max($0.position / $0.duration, 0), 1) }
    }
}
