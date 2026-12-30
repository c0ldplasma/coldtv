import Foundation
import Testing
import os

@testable import ColdTVCore

private let start = Date(timeIntervalSince1970: 1_798_582_640)
private let dateStyle = Date.ISO8601FormatStyle(includingFractionalSeconds: true)

/// The notation of `Spec/playback/SPEC.md`.
private struct FakePlaylist: Decodable {
    let source: String, from: Int, kinds: String
    let upcoming: [String]?

    var text: String {
        var lines = ["#EXTM3U", "#EXT-X-VERSION:3", "#EXT-X-TARGETDURATION:6", "#EXT-X-MEDIA-SEQUENCE:\(from)"]
        if kinds.contains("a") {
            lines.append(##"#EXT-X-DATERANGE:ID="stitched-ad-1",CLASS="twitch-stitched-ad",X-TV-TWITCH-AD-ROLL-TYPE="MIDROLL""##)
        }
        for (offset, kind) in kinds.enumerated() {
            let index = from + offset
            lines += [
                "#EXT-X-PROGRAM-DATE-TIME:\(start.addingTimeInterval(Double(index) * 2).formatted(dateStyle))",
                "#EXTINF:2.000,\(kind == "l" ? "live" : "Amazon|123")", "https://cdn/\(source)-\(kind)\(index).ts",
            ]
        }
        lines += (upcoming ?? []).map { "#EXT-X-TWITCH-PREFETCH:https://cdn/\($0).ts" }
        return lines.joined(separator: "\n")
    }
}

private func segments(_ text: String) -> [String] {
    text.split(separator: "\n").filter { $0.hasPrefix("https") }.map {
        $0.replacingOccurrences(of: "https://cdn/", with: "").replacingOccurrences(of: ".ts", with: "")
    }
}

private func tag(_ name: String, _ text: String) -> Int? {
    text.split(separator: "\n").first { $0.hasPrefix("#\(name):") }.flatMap { Int($0.split(separator: ":")[1]) }
}

private struct VariantsInput: Decodable { let master: [String], quality: String? }
private struct VariantsExpect: Decodable { let names: [String], picked: String? }

private struct MediaInput: Decodable { let lines: [String] }
private struct MediaExpect: Decodable, Equatable {
    struct Segment: Decodable, Equatable {
        let url: String, duration: Double, date: String?, isAd: Bool, isDiscontinuity: Bool, map: String?

        init(_ segment: MediaSegment) {
            url = segment.url
            duration = segment.duration
            date = segment.date?.formatted(dateStyle)
            isAd = segment.isAd
            isDiscontinuity = segment.isDiscontinuity
            map = segment.map
        }
    }
    let hasAds: Bool, hasEnded: Bool, segments: [Segment], upcoming: [Segment]

    init(_ playlist: MediaPlaylist) {
        hasAds = playlist.hasAds
        hasEnded = playlist.hasEnded
        segments = playlist.segments.map(Segment.init)
        upcoming = playlist.upcoming.map(Segment.init)
    }
}

private struct StitcherInput: Decodable { let capacity: Int, append: [FakePlaylist] }
private struct StitcherExpect: Decodable, Equatable {
    let segments: [String], mediaSequence: Int?, discontinuitySequence: Int?, targetDuration: Int?
    let discontinuities: Int
}

struct PlaylistTests {
    @Test(arguments: Fixtures.cases("playback/variants", VariantsInput.self, VariantsExpect.self))
    private func variants(_ c: FixtureCase<VariantsInput, VariantsExpect>) {
        let variants = M3U8.variants(c.input.master.joined(separator: "\n"))
        #expect(variants.map(\.name) == c.expect.names)
        #expect(LiveStreamSource.pick(c.input.quality, from: variants, like: [])?.name == c.expect.picked)
    }

    @Test(arguments: Fixtures.cases("playback/media", MediaInput.self, MediaExpect.self))
    private func media(_ c: FixtureCase<MediaInput, MediaExpect>) {
        #expect(MediaExpect(M3U8.media(c.input.lines.joined(separator: "\n"))) == c.expect)
    }

    @Test(arguments: Fixtures.cases("playback/stitcher", StitcherInput.self, StitcherExpect.self))
    private func stitcher(_ c: FixtureCase<StitcherInput, StitcherExpect>) {
        var stitcher = PlaylistStitcher(capacity: c.input.capacity)
        for playlist in c.input.append {
            stitcher.append(M3U8.media(playlist.text).segments, from: playlist.source)
        }
        let text = stitcher.render()
        let result = StitcherExpect(
            segments: segments(text), mediaSequence: tag("EXT-X-MEDIA-SEQUENCE", text),
            discontinuitySequence: tag("EXT-X-DISCONTINUITY-SEQUENCE", text),
            targetDuration: tag("EXT-X-TARGETDURATION", text),
            discontinuities: text.components(separatedBy: "#EXT-X-DISCONTINUITY\n").count - 1)
        #expect(result == c.expect)
    }
}

/// Twitch, with the playlist every player type currently gets.
private final class FakeTwitch: @unchecked Sendable {
    private let lock = NSLock()
    private var media: [String: String] = [:]
    private var expired: Set<String> = []
    private var sessions = 0
    private var _tokens = 0
    private var _now = start
    private var _statuses: [String] = []
    private var _withLogin: [String] = []

    var tokens: Int { lock.withLock { _tokens } }
    var now: Date { lock.withLock { _now } }
    var statuses: [String] { lock.withLock { _statuses } }

    /// The types that were asked for with a login.
    var withLogin: [String] { lock.withLock { _withLogin } }

    func begin(_ step: SourceInput.Step) {
        lock.withLock {
            media = step.media.mapValues(\.text)
            _now += step.after ?? 0
            if step.expire == true { expired = Set((0...sessions).map(String.init)) }
        }
    }

    func wait(minutes: Double) { lock.withLock { _now += minutes * 60 } }

    func report(_ status: PlaybackStatus) {
        let text =
            switch status {
            case .live(let quality): "live \(quality)"
            case .blockingAd(let quality): "blockingAd \(quality)"
            case .waitingForAd: "waitingForAd"
            }
        lock.withLock { _statuses.append(text) }
    }

    var transport: Transport {
        { [self] request in
            let url = request.url!
            return lock.withLock {
                if url.host() == "gql.twitch.tv" {
                    let json = try! JSONSerialization.jsonObject(with: request.httpBody!) as! [String: Any]
                    let player = (json["variables"] as! [String: Any])["playerType"] as! String
                    _tokens += 1
                    if let authorization = request.value(forHTTPHeaderField: "Authorization") {
                        _withLogin.append(player)
                        if authorization != "OAuth good" { return (Data("{}".utf8), 401) }
                    }
                    let answer = #"{"data":{"streamPlaybackAccessToken":{"signature":"s","value":"\#(player)"}}}"#
                    return (Data(answer.utf8), 200)
                }
                if url.host() == "usher.ttvnw.net" {
                    let query = URLComponents(url: url, resolvingAgainstBaseURL: false)!.queryItems!
                    let player = query.first { $0.name == "token" }!.value!
                    sessions += 1
                    let size = player == "autoplay" ? "640x360" : "1920x1080"
                    let master = "#EXT-X-STREAM-INF:RESOLUTION=\(size),FRAME-RATE=60\nhttps://media/\(player)/\(sessions)"
                    return (Data(master.utf8), 200)
                }
                let parts = url.pathComponents
                if expired.contains(parts[2]) { return (Data(), 403) }
                guard let text = media[parts[1]] else { return (Data(), 500) }
                return (Data(text.utf8), 200)
            }
        }
    }
}

private struct SourceInput: Decodable {
    struct Step: Decodable { let media: [String: FakePlaylist], after: Double?, expire: Bool? }
    let lowLatency: Bool, steps: [Step]
}
private struct SourceExpect: Decodable {
    struct Step: Decodable, Equatable { let playlist: [String]?, tokens: Int }
    let steps: [Step], statuses: [String]
}

struct LiveStreamSourceTests {
    @Test(arguments: Fixtures.cases("playback/live-source", SourceInput.self, SourceExpect.self))
    private func liveSource(_ c: FixtureCase<SourceInput, SourceExpect>) async throws {
        let twitch = FakeTwitch()
        let source = LiveStreamSource(
            sessions: StreamSessions(login: "x", transport: twitch.transport), quality: nil,
            isLowLatency: c.input.lowLatency,
            now: { twitch.now }, onStatus: { twitch.report($0) })
        for (step, expected) in zip(c.input.steps, c.expect.steps) {
            twitch.begin(step)
            var playlist: [String]?
            do { playlist = segments(try await source.playlist()) } catch is WaitingForAd {}
            #expect(SourceExpect.Step(playlist: playlist, tokens: twitch.tokens) == expected)
        }
        #expect(c.input.steps.count == c.expect.steps.count)
        #expect(twitch.statuses == c.expect.statuses)
    }

    @Test func keepsSessionsBetweenStreams() async throws {
        let twitch = FakeTwitch()
        let store = StreamSessionStore(accessToken: { nil }, transport: twitch.transport, now: { twitch.now })
        _ = try await store.sessions("x").variants("popout")
        #expect(twitch.tokens == 1)
        twitch.wait(minutes: 9)
        _ = try await store.sessions("x").variants("popout")
        #expect(twitch.tokens == 1)
        _ = try await store.sessions("y").variants("popout")
        #expect(twitch.tokens == 2)
        twitch.wait(minutes: 10)
        _ = try await store.sessions("x").variants("popout")
        #expect(twitch.tokens == 3)
    }

    @Test func usesTheLoginOnlyFor360p() async throws {
        let twitch = FakeTwitch()
        let sessions = StreamSessions(login: "x", accessToken: "good", transport: twitch.transport)
        for player in [LiveStreamSource.mainPlayer] + LiveStreamSource.backupPlayers {
            _ = try await sessions.variants(player)
        }
        #expect(twitch.withLogin == ["autoplay"])
    }

    @Test func goesOnWithoutARefusedLogin() async throws {
        let twitch = FakeTwitch()
        let sessions = StreamSessions(login: "x", accessToken: "bad", transport: twitch.transport)
        #expect(try await sessions.variants("autoplay").count == 1)
        #expect(twitch.tokens == 2)
    }

    @Test func opensNewSessionsAfterALogin() async {
        let twitch = FakeTwitch()
        let isLoggedIn = OSAllocatedUnfairLock(initialState: false)
        let store = StreamSessionStore(
            accessToken: { isLoggedIn.withLock { $0 } ? "good" : nil }, transport: twitch.transport)
        let before = await store.sessions("x")
        isLoggedIn.withLock { $0 = true }
        let after = await store.sessions("x")
        #expect(after !== before)
        #expect(await store.sessions("x") === after)
    }
}
