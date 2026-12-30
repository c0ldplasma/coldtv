import Foundation

/// Notices when followed channels go live.
public struct LiveTracker: Sendable {
    /// When each channel was last seen live. Nil until the first look, which only tells who is live already.
    private var lastSeen: [String: Date]?
    /// A stream that drops out for less than this has only had connection problems.
    static let interruption: TimeInterval = 15 * 60

    public init() {}

    /// The streams that have started since the last call.
    public mutating func update(_ streams: [LiveStream], now: Date) -> [LiveStream] {
        let known = lastSeen
        var seen = known ?? [:]
        for stream in streams { seen[stream.id] = now }
        lastSeen = seen.filter { now.timeIntervalSince($0.value) < Self.interruption }
        guard let known else { return [] }
        return streams.filter { stream in
            guard let last = known[stream.id] else {
                // After a long break without looking, e.g. on standby, old streams are no news.
                return stream.startedAt.map { now.timeIntervalSince($0) < Self.interruption } ?? true
            }
            return now.timeIntervalSince(last) >= Self.interruption
                && stream.startedAt.map { now.timeIntervalSince($0) < Self.interruption } ?? true
        }
    }
}
