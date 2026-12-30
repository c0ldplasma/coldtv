import Foundation

/// One quality of a stream, from the master playlist.
public struct StreamVariant: Equatable, Sendable {
    public let name: String
    public let height: Int
    public let frameRate: Double
    public let url: URL
}

public struct MediaSegment: Equatable, Sendable {
    public var url: String
    public var duration: Double
    public var date: Date?
    public var isAd = false
    public var isDiscontinuity = false
    /// The `#EXT-X-MAP` line that applies to it, for fragmented MP4.
    public var map: String?
}

public struct MediaPlaylist: Equatable, Sendable {
    public var segments: [MediaSegment] = []
    /// Segments that are still being recorded, with an assumed length. Their download lasts as long as the recording.
    public var upcoming: [MediaSegment] = []
    public var hasAds = false
    public var hasEnded = false
}

public enum M3U8 {
    public static func variants(_ text: String) -> [StreamVariant] {
        let lines = self.lines(text)
        return zip(lines, lines.dropFirst()).compactMap { line, next in
            guard line.hasPrefix("#EXT-X-STREAM-INF:"), let url = URL(string: next), !next.hasPrefix("#") else {
                return nil
            }
            let attributes = self.attributes(line)
            // Audio only has no resolution.
            guard let height = attributes["RESOLUTION"]?.split(separator: "x").last.flatMap({ Int($0) }) else {
                return nil
            }
            let frameRate = Double(attributes["FRAME-RATE"] ?? "") ?? 30
            return StreamVariant(
                name: "\(height)p\(frameRate >= 50 ? "\(Int(frameRate.rounded()))" : "")", height: height,
                frameRate: frameRate, url: url)
        }
        .sorted { ($0.height, $0.frameRate) > ($1.height, $1.frameRate) }
    }

    public static func media(_ text: String) -> MediaPlaylist {
        var playlist = MediaPlaylist()
        // Twitch marks an ad break with a "stitched-ad" date range, and titles only the stream's own segments "live".
        playlist.hasAds = text.contains("stitched")
        var duration = 0.0
        var title = ""
        var date: Date?
        var discontinuity = false
        var map: String?
        var upcoming: [String] = []
        for line in lines(text) {
            if line.hasPrefix("#EXTINF:") {
                let parts = line.dropFirst("#EXTINF:".count).split(separator: ",", maxSplits: 1)
                duration = parts.first.flatMap { Double($0) } ?? 0
                title = parts.count > 1 ? String(parts[1]) : ""
            } else if line.hasPrefix("#EXT-X-PROGRAM-DATE-TIME:") {
                let value = String(line.dropFirst("#EXT-X-PROGRAM-DATE-TIME:".count))
                date =
                    (try? Date(value, strategy: Date.ISO8601FormatStyle(includingFractionalSeconds: true)))
                    ?? (try? Date(value, strategy: .iso8601))
            } else if line == "#EXT-X-DISCONTINUITY" {
                discontinuity = true
            } else if line.hasPrefix("#EXT-X-MAP:") {
                map = line
            } else if line.hasPrefix("#EXT-X-TWITCH-PREFETCH:") {
                upcoming.append(String(line.dropFirst("#EXT-X-TWITCH-PREFETCH:".count)))
            } else if line == "#EXT-X-ENDLIST" {
                playlist.hasEnded = true
            } else if !line.hasPrefix("#") {
                playlist.segments.append(
                    MediaSegment(
                        url: line, duration: duration, date: date, isAd: playlist.hasAds && title != "live",
                        isDiscontinuity: discontinuity, map: map))
                // Without its own date a segment starts where the one before it ends.
                date = date?.addingTimeInterval(duration)
                discontinuity = false
                title = ""
            }
        }
        // Around an ad it's unknown whether the next segment is one.
        if !playlist.hasAds, var next = playlist.segments.last, next.date != nil {
            for url in upcoming {
                next.date = next.end
                next.url = url
                next.isDiscontinuity = false
                playlist.upcoming.append(next)
            }
        }
        return playlist
    }

    private static func lines(_ text: String) -> [String] {
        text.split(whereSeparator: \.isNewline).map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
    }

    static func attributes(_ line: String) -> [String: String] {
        var result: [String: String] = [:]
        let pattern = /([A-Z0-9-]+)=(?:"([^"]*)"|([^,]*))/
        for match in line.matches(of: pattern) {
            result[String(match.1)] = String(match.2 ?? match.3 ?? "")
        }
        return result
    }
}
