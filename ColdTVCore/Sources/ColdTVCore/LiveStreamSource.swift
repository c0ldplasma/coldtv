import Foundation

public enum PlaybackStatus: Equatable, Sendable {
    case live(quality: String)
    /// An ad runs in the main stream; the picture comes from a backup source.
    case blockingAd(quality: String)
    /// An ad runs in every source; nothing to show until it ends.
    case waitingForAd
}

public enum StreamError: Error, LocalizedError {
    case offline
    case notAvailable
    case videoGone

    public var errorDescription: String? {
        switch self {
        case .offline: "The stream is offline"
        case .videoGone: "This video no longer exists"
        case .notAvailable: "Twitch does not provide this without a subscription or in your region"
        }
    }
}

/// There is nothing to play yet.
struct WaitingForAd: Error {}

/// Loads a channel's live playlist and replaces ads with the stream itself.
///
/// The idea is that of TwitchAdSolutions' "vaft" script (https://github.com/pixeltris/TwitchAdSolutions): Twitch puts
/// ads into a viewing session, and sessions of other player types often have none at the same moment.
public actor LiveStreamSource {
    static let mainPlayer = "popout"
    /// In order of preference: all but the last have every quality, that one goes up to 360p, but
    /// never has ads when the viewer is logged in.
    static let backupPlayers = ["site", "popout-backup", "embed", "autoplay"]
    /// How long a backup that failed is left alone.
    static let backupPause: TimeInterval = 10
    /// How long a backup may show ads before a new session is tried: longer than the ad every session may start with.
    static let backupPatience: TimeInterval = 20

    public nonisolated var login: String { sessions.login }
    private let sessions: StreamSessions
    private let quality: String?
    private let isLowLatency: Bool
    private let now: @Sendable () -> Date
    private let onStatus: @Sendable (PlaybackStatus) -> Void

    private var pausedUntil: [String: Date] = [:]
    private var adSince: [String: Date] = [:]
    private var stitcher = PlaylistStitcher()
    private var status: PlaybackStatus?

    /// - Parameters:
    ///   - quality: the name of a variant, or nil for the best one.
    ///   - isLowLatency: whether to play segments while they are still being recorded.
    public init(
        sessions: StreamSessions, quality: String?, isLowLatency: Bool = false,
        now: @escaping @Sendable () -> Date = { .now },
        onStatus: @escaping @Sendable (PlaybackStatus) -> Void
    ) {
        self.sessions = sessions
        self.quality = quality
        self.isLowLatency = isLowLatency
        self.now = now
        self.onStatus = onStatus
    }

    /// The names of the qualities, best first.
    public func qualities() async throws -> [String] {
        try await sessions.variants(Self.mainPlayer).map(\.name)
    }

    /// Waits until there is something to play, which takes a moment when every source starts with an ad.
    public func waitUntilReady() async throws {
        while true {
            do {
                _ = try await playlist()
                return
            } catch is WaitingForAd {
                try await Task.sleep(for: .seconds(2))
            }
        }
    }

    /// The current playlist for the player, free of ads.
    public func playlist() async throws -> String {
        let main = try await mainPlaylist()
        stitcher.append(segments(main.playlist), from: Self.mainPlayer)
        guard main.playlist.hasAds, main.playlist.segments.last?.isAd != false else {
            report(.live(quality: main.quality))
            return stitcher.render(ended: main.playlist.hasEnded)
        }

        for player in Self.backupPlayers where pausedUntil[player, default: .distantPast] <= now() {
            do {
                let backup = try await load(player)
                // The end of the playlist is what comes next, so an ad there means this source is in a break as well.
                stitcher.append(segments(backup.playlist), from: player)
                if backup.playlist.segments.last?.isAd == false {
                    adSince[player] = nil
                    report(.blockingAd(quality: backup.quality))
                    return stitcher.render()
                }
                // A new session may start with an ad of its own, so this one gets the time to finish.
                let since = adSince[player] ?? now()
                adSince[player] = since
                if now().timeIntervalSince(since) < Self.backupPatience { continue }
            } catch is CancellationError {
                throw CancellationError()
            } catch {
                // The next source may still work.
                pausedUntil[player] = now().addingTimeInterval(Self.backupPause)
            }
            adSince[player] = nil
            await sessions.close(player)
        }
        report(.waitingForAd)
        guard !stitcher.isEmpty else { throw WaitingForAd() }
        return stitcher.render()
    }

    private func segments(_ playlist: MediaPlaylist) -> [MediaSegment] {
        isLowLatency ? playlist.segments + playlist.upcoming : playlist.segments
    }

    private func report(_ new: PlaybackStatus) {
        guard new != status else { return }
        status = new
        onStatus(new)
    }

    // MARK: Requests

    private func mainPlaylist() async throws -> (playlist: MediaPlaylist, quality: String) {
        do {
            return try await load(Self.mainPlayer)
        } catch let error as HTTPError where (400..<500).contains(error.status) {
            // Playlist addresses expire, and change when the streamer reconnects.
            await sessions.close(Self.mainPlayer)
            return try await load(Self.mainPlayer)
        }
    }

    private func load(_ player: String) async throws -> (playlist: MediaPlaylist, quality: String) {
        let variants = try await sessions.variants(player)
        guard let variant = Self.pick(quality, from: variants, like: await sessions.known(Self.mainPlayer)) else {
            throw StreamError.offline
        }
        let data = try await HTTP.checked(URLRequest(url: variant.url), sessions.transport)
        return (M3U8.media(String(decoding: data, as: UTF8.self)), variant.name)
    }

    /// The variant called `quality`, or else the one closest to its size.
    static func pick(_ quality: String?, from variants: [StreamVariant], like main: [StreamVariant]) -> StreamVariant? {
        guard let quality else { return variants.first }
        if let exact = variants.first(where: { $0.name == quality }) { return exact }
        let height = main.first { $0.name == quality }?.height ?? Int(quality.prefix { $0 != "p" }) ?? .max
        return variants.min { abs($0.height - height) < abs($1.height - height) }
    }
}
