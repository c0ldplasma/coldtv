import Foundation
import Testing

@testable import ColdTVCore

private actor Server {
    var refreshes = 0
    var refreshStatus = 200
    var urls: [String] = []
    /// What every request gets instead of streams.
    private var page: Data?
    func use(_ data: JSONValue) throws { page = try JSONEncoder().encode(["data": data]) }
    func rejectRefresh() { refreshStatus = 400 }

    func answer(_ request: URLRequest) -> (Data, Int) {
        let url = request.url!.absoluteString
        if url.hasPrefix("https://id.twitch.tv/oauth2/token") {
            let body = String(decoding: request.httpBody!, as: UTF8.self)
            if body.contains("device_code=") {
                return (Data(#"{"status":400,"message":"authorization_pending"}"#.utf8), 400)
            }
            refreshes += 1
            return (Data(#"{"access_token":"new","refresh_token":"r2","message":"Invalid refresh token"}"#.utf8), refreshStatus)
        }
        if request.value(forHTTPHeaderField: "Authorization") != "Bearer new" {
            return (Data(#"{"status":401,"message":"Invalid OAuth token"}"#.utf8), 401)
        }
        if url.contains("chat/messages") {
            return (Data(#"{"data":[{"is_sent":false,"drop_reason":{"code":"x","message":"Slow down"}}]}"#.utf8), 200)
        }
        urls.append(url)
        if let page { return (page, 200) }
        let cursor = url.contains("after=") ? "" : "next"
        let stream = """
            {"user_id":"\(cursor)1","user_login":"l","user_name":"L","game_name":"G","title":"T","viewer_count":5,
            "started_at":"2026-12-29T20:00:00Z","thumbnail_url":"https://t/{width}x{height}.jpg","language":"\(cursor.isEmpty ? "de" : "en")"}
            """
        return (Data(#"{"data":[\#(stream)],"pagination":{"cursor":"\#(cursor)"}}"#.utf8), 200)
    }
}

private struct SearchInput: Decodable { let text: String, data: JSONValue }
private struct SearchExpect: Decodable { let live: [String], offline: [String] }
private struct VideoExpect: Decodable, Equatable {
    let id: String, title: String, createdAt: Double?, duration: Double, views: Int, thumbnail: String?
}
private struct TrackerInput: Decodable {
    struct Step: Decodable { let at: Double, live: [Stream] }
    struct Stream: Decodable { let id: String, startedAt: Double? }
    let steps: [Step]
}
private struct ProgressInput: Decodable {
    struct Save: Decodable { let id: String, position: Double, duration: Double }
    let saves: [Save], id: String
}
private struct ProgressExpect: Decodable { let resume: Double?, fraction: Double? }
private struct LanguagesInput: Decodable { let setting: String, streams: [String] }

struct APITests {
    private let server = Server()
    private let saved = Saved()

    private actor Saved {
        var tokens: [LoginToken] = []
        func add(_ token: LoginToken) { tokens.append(token) }
    }

    private func api() -> TwitchAPI {
        TwitchAPI(
            token: LoginToken(accessToken: "old", refreshToken: "r1", userID: "7", login: "me"),
            transport: { [server] in await server.answer($0) }, onNewToken: { [saved] token in Task { await saved.add(token) } })
    }

    @Test func refreshesOnceForParallelRequests() async throws {
        let api = api()
        async let first = api.followedStreams()
        async let second = api.topStreams()
        #expect(try await first.count == 2)
        #expect(try await second.first?.thumbnailURL?.absoluteString == "https://t/640x360.jpg")
        #expect(await server.refreshes == 1)
        #expect(await api.token == LoginToken(accessToken: "new", refreshToken: "r2", userID: "7", login: "me"))
    }

    @Test func asksForTheSelectedLanguages() async throws {
        _ = try await api().topStreams(categoryID: "5", languages: ["en", "de"])
        #expect(await server.urls.last?.hasSuffix("first=100&game_id=5&language=de&language=en") == true)
    }

    @Test(arguments: Fixtures.cases("twitch/search", SearchInput.self, SearchExpect.self))
    private func search(_ c: FixtureCase<SearchInput, SearchExpect>) async throws {
        try await server.use(c.input.data)
        let result = try await api().search(c.input.text)
        #expect(result.live.map(\.channel.login) == c.expect.live)
        #expect(result.offline.map(\.channel.login) == c.expect.offline)
    }

    @Test(arguments: Fixtures.cases("twitch/videos", JSONValue.self, VideoExpect.self))
    private func videos(_ c: FixtureCase<JSONValue, VideoExpect>) async throws {
        try await server.use(.array([c.input]))
        let video = try #require(try await api().videos(Channel(id: "1", login: "a", name: "A")).first)
        #expect(
            VideoExpect(
                id: video.id, title: video.title, createdAt: video.createdAt.map { $0.timeIntervalSince1970 * 1000 },
                duration: video.duration, views: video.views, thumbnail: video.thumbnailURL?.absoluteString) == c.expect)
    }

    @Test(arguments: Fixtures.cases("twitch/live-tracker", TrackerInput.self, [[String]].self))
    private func liveTracker(_ c: FixtureCase<TrackerInput, [[String]]>) {
        var tracker = LiveTracker()
        let new = c.input.steps.map { step in
            let streams = step.live.map {
                LiveStream(
                    channel: Channel(id: $0.id, login: $0.id, name: $0.id), title: "", game: "", viewers: 1,
                    startedAt: $0.startedAt.map(Date.init(timeIntervalSince1970:)), thumbnailURL: nil, language: "")
            }
            return tracker.update(streams, now: Date(timeIntervalSince1970: step.at)).map(\.id)
        }
        #expect(new == c.expect)
    }

    @Test(arguments: Fixtures.cases("twitch/watch-progress", ProgressInput.self, ProgressExpect.self))
    private func watchProgress(_ c: FixtureCase<ProgressInput, ProgressExpect>) {
        var progress = WatchProgress()
        for save in c.input.saves { progress.save(save.id, position: save.position, duration: save.duration, now: .now) }
        #expect(progress.resumePosition(c.input.id) == c.expect.resume)
        #expect(progress.fraction(c.input.id).map { ($0 * 10_000).rounded() / 10_000 } == c.expect.fraction)
    }

    @Test func forgetsTheOldestVideos() {
        var progress = WatchProgress()
        for id in 0...WatchProgress.capacity {
            progress.save("\(id)", position: 40, duration: 200, now: Date(timeIntervalSince1970: Double(id)))
        }
        #expect(progress.fraction("0") == nil && progress.fraction("1") != nil)
    }

    @Test(arguments: Fixtures.cases("twitch/languages", LanguagesInput.self, LanguagesInput.self))
    private func languages(_ c: FixtureCase<LanguagesInput, LanguagesInput>) {
        let selection = StreamLanguage.selection(c.input.setting)
        let streams = c.input.streams.map {
            LiveStream(
                channel: Channel(id: $0, login: $0, name: $0), title: "", game: "", viewers: nil, startedAt: nil,
                thumbnailURL: nil, language: $0)
        }
        #expect(StreamLanguage.text(selection) == c.expect.setting)
        #expect(streams.inLanguages(selection).map(\.language) == c.expect.streams)
    }

    @Test func reportsAnExpiredLogin() async throws {
        await server.rejectRefresh()
        await #expect(throws: LoginExpired.self) { try await api().topStreams() }
    }

    @Test func reportsADroppedMessage() async throws {
        await #expect(throws: HTTPError(status: 200, message: "Slow down")) {
            try await api().sendMessage("hi", channelID: "1")
        }
    }

    @Test func putsTheCodeIntoTheAddress() async throws {
        let body = #"{"device_code":"d","user_code":"ABCD","verification_uri":"https://www.twitch.tv/activate","expires_in":60,"interval":1}"#
        let code = try await TwitchAuth(transport: { _ in (Data(body.utf8), 200) }).requestCode()
        #expect(code.verificationURL.absoluteString == "https://www.twitch.tv/activate?device-code=ABCD")
    }

    @Test func keepsWaitingWhileTheCodeIsUnconfirmed() async throws {
        let auth = TwitchAuth(transport: { [server] in await server.answer($0) })
        let code = DeviceCode(
            deviceCode: "d", userCode: "U", verificationURL: URL(string: "https://t")!, expiresIn: 60, interval: 1)
        #expect(try await auth.poll(code) == nil)
    }
}
