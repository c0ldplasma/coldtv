import Foundation

/// Builds one continuous live playlist from the ad-free segments of several sources.
///
/// While Twitch plays an ad in the main stream, the stream itself goes on in a backup source. All of them carry the
/// same wall-clock dates, so the next segment is simply the one that starts where the last one ended. The player
/// only sees a playlist whose sequence numbers always go up, unlike the numbers of the separate sources.
public struct PlaylistStitcher: Sendable {
    private struct Entry {
        var segment: MediaSegment
        var source: String
        var discontinuity: Bool
    }

    private var entries: [Entry] = []
    private var sequence = 0
    private var discontinuitySequence = 0
    private var targetDuration = 2
    private let capacity: Int

    public init(capacity: Int = 15) {
        self.capacity = capacity
    }

    public var isEmpty: Bool { entries.isEmpty }

    /// Adds the segments that come after the last one. Returns how many those were.
    @discardableResult
    public mutating func append(_ segments: [MediaSegment], from source: String) -> Int {
        var added = 0
        for segment in segments where !segment.isAd {
            var discontinuity = segment.isDiscontinuity
            if let last = entries.last {
                guard isNew(segment, after: last.segment) else { continue }
                discontinuity = discontinuity || last.source != source || last.segment.map != segment.map
                if let end = last.segment.end, let start = segment.date, start.timeIntervalSince(end) > 0.5 {
                    discontinuity = true
                }
            } else {
                discontinuity = false
            }
            entries.append(Entry(segment: segment, source: source, discontinuity: discontinuity))
            targetDuration = max(targetDuration, Int(segment.duration.rounded(.up)))
            added += 1
        }
        while entries.count > capacity {
            if entries.removeFirst().discontinuity { discontinuitySequence += 1 }
            sequence += 1
        }
        return added
    }

    private func isNew(_ segment: MediaSegment, after last: MediaSegment) -> Bool {
        if let end = last.end, let start = segment.date { return start.timeIntervalSince(end) > -0.5 }
        return !entries.contains { $0.segment.url == segment.url }
    }

    public func render(ended: Bool = false) -> String {
        var lines = [
            "#EXTM3U", "#EXT-X-VERSION:6", "#EXT-X-TARGETDURATION:\(targetDuration)",
            "#EXT-X-MEDIA-SEQUENCE:\(sequence)", "#EXT-X-DISCONTINUITY-SEQUENCE:\(discontinuitySequence)",
        ]
        var map: String?
        for entry in entries {
            if entry.discontinuity { lines.append("#EXT-X-DISCONTINUITY") }
            if let newMap = entry.segment.map, newMap != map { lines.append(newMap) }
            map = entry.segment.map
            if let date = entry.segment.date {
                let text = date.formatted(Date.ISO8601FormatStyle(includingFractionalSeconds: true))
                lines.append("#EXT-X-PROGRAM-DATE-TIME:\(text)")
            }
            lines.append(String(format: "#EXTINF:%.3f,", locale: Locale(identifier: "en_US_POSIX"), entry.segment.duration))
            lines.append(entry.segment.url)
        }
        if ended { lines.append("#EXT-X-ENDLIST") }
        return lines.joined(separator: "\n") + "\n"
    }
}

extension MediaSegment {
    var end: Date? { date?.addingTimeInterval(duration) }
}
