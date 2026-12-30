import Foundation

public struct Channel: Hashable, Sendable, Identifiable {
    public let id: String
    public let login: String
    public let name: String

    public init(id: String, login: String, name: String) {
        self.id = id
        self.login = login
        self.name = name
    }
}

public struct LiveStream: Hashable, Sendable, Identifiable {
    public let channel: Channel
    public let title: String
    public let game: String
    public let viewers: Int?
    public let startedAt: Date?
    public let thumbnailURL: URL?
    /// The code of the language, like "de".
    public let language: String

    public var id: String { channel.id }
}

/// A channel with its picture.
public struct ChannelInfo: Hashable, Sendable, Identifiable {
    public let channel: Channel
    public let avatarURL: URL?

    public var id: String { channel.id }
}

public struct ChannelProfile: Hashable, Sendable {
    public let info: ChannelInfo
    public let description: String
    public let followers: Int?
    /// Nil when the channel is offline.
    public let stream: LiveStream?
}

public struct StreamCategory: Hashable, Sendable, Identifiable {
    public let id: String
    public let name: String
    public let imageURL: URL?
}

/// A past broadcast.
public struct Video: Hashable, Sendable, Identifiable {
    public let id: String
    public let title: String
    public let createdAt: Date?
    public let duration: TimeInterval
    public let views: Int
    public let thumbnailURL: URL?
}

public struct LoginExpired: Error, LocalizedError {
    public init() {}
    public var errorDescription: String? { "Your Twitch login has expired" }
}

/// Twitch's Helix API as the logged-in user. Renews the access token (valid for about four hours) when needed.
public actor TwitchAPI {
    public private(set) var token: LoginToken
    private let auth: TwitchAuth
    private let transport: Transport
    private let onNewToken: @Sendable (LoginToken) -> Void
    private var refreshing: Task<LoginToken, Error>?

    public init(
        token: LoginToken, transport: @escaping Transport = HTTP.transport,
        onNewToken: @escaping @Sendable (LoginToken) -> Void
    ) {
        self.token = token
        self.transport = transport
        self.auth = TwitchAuth(transport: transport)
        self.onNewToken = onNewToken
    }

    // MARK: Streams

    public func followedStreams() async throws -> [LiveStream] {
        var streams: [LiveStream] = []
        var cursor = ""
        repeat {
            var query = [("user_id", token.userID), ("first", "100")]
            if !cursor.isEmpty { query.append(("after", cursor)) }
            let page: Page<StreamBody> = try await get("streams/followed", query)
            streams += page.data.elements.map(\.stream)
            cursor = page.pagination?.cursor ?? ""
        } while !cursor.isEmpty
        return streams
    }

    /// The most watched streams, of one category or all.
    public func topStreams(categoryID: String? = nil, languages: Set<String> = []) async throws -> [LiveStream] {
        var query = [("first", "100")]
        if let categoryID { query.append(("game_id", categoryID)) }
        query += languages.sorted().map { ("language", $0) }
        let page: Page<StreamBody> = try await get("streams", query)
        return page.data.elements.map(\.stream)
    }

    public func topCategories() async throws -> [StreamCategory] {
        struct Body: Decodable { let id: String, name: String, box_art_url: String }
        let page: Page<Body> = try await get("games/top", [("first", "100")])
        return page.data.elements.map {
            StreamCategory(id: $0.id, name: $0.name, imageURL: Self.image($0.box_art_url, width: 380, height: 506))
        }
    }

    // MARK: Channels

    /// Channels by name, those that match best first.
    public func search(_ text: String) async throws -> (live: [LiveStream], offline: [ChannelInfo]) {
        struct Body: Decodable {
            let id: String, broadcaster_login: String, display_name: String, broadcaster_language: String?
            let is_live: Bool, title: String, game_name: String, started_at: String?, thumbnail_url: String
        }
        let page: Page<Body> = try await get("search/channels", [("query", text), ("first", "60")])
        // Twitch returns them in no useful order.
        let name = text.lowercased().filter { $0 != " " }
        func rank(_ body: Body) -> Int {
            let names = [body.broadcaster_login, body.display_name.lowercased()]
            return names.contains(name) ? 0 : names.contains { $0.hasPrefix(name) } ? 1 : 2
        }
        let found = page.data.elements.enumerated()
            .sorted { (rank($0.element), $0.offset) < (rank($1.element), $1.offset) }.map(\.element)
        func channel(_ body: Body) -> Channel {
            Channel(id: body.id, login: body.broadcaster_login, name: body.display_name)
        }
        let live = found.filter(\.is_live).map { body in
            LiveStream(
                channel: channel(body), title: body.title, game: body.game_name, viewers: nil,
                startedAt: body.started_at.flatMap(Self.date),
                thumbnailURL: URL(
                    string: "https://static-cdn.jtvnw.net/previews-ttv/live_user_\(body.broadcaster_login)-640x360.jpg"),
                language: body.broadcaster_language ?? "")
        }
        let offline = found.filter { !$0.is_live }.map {
            ChannelInfo(channel: channel($0), avatarURL: URL(string: $0.thumbnail_url))
        }
        return (live, offline)
    }

    public func profile(_ channel: Channel) async throws -> ChannelProfile {
        struct User: Decodable { let description: String, profile_image_url: String }
        struct Followers: Decodable { let total: Int }
        async let users: Page<User> = get("users", [("id", channel.id)])
        async let streams: Page<StreamBody> = get("streams", [("user_id", channel.id)])
        async let followers: Followers? = try? get("channels/followers", [("broadcaster_id", channel.id), ("first", "1")])
        let user = try await users.data.elements.first
        return ChannelProfile(
            info: ChannelInfo(channel: channel, avatarURL: user.flatMap { URL(string: $0.profile_image_url) }),
            description: user?.description ?? "", followers: await followers?.total,
            stream: try await streams.data.elements.first?.stream)
    }

    public func isFollowing(_ channel: Channel) async throws -> Bool {
        struct Body: Decodable { let broadcaster_id: String }
        let page: Page<Body> = try await get(
            "channels/followed", [("user_id", token.userID), ("broadcaster_id", channel.id)])
        return !page.data.elements.isEmpty
    }

    /// The channel's past broadcasts, newest first.
    public func videos(_ channel: Channel) async throws -> [Video] {
        struct Body: Decodable {
            let id: String, title: String, created_at: String, duration: String, view_count: Int, thumbnail_url: String
        }
        let page: Page<Body> = try await get(
            "videos", [("user_id", channel.id), ("type", "archive"), ("sort", "time"), ("first", "100")])
        return page.data.elements.map {
            Video(
                id: $0.id, title: $0.title, createdAt: Self.date($0.created_at), duration: Self.duration($0.duration),
                views: $0.view_count, thumbnailURL: Self.image($0.thumbnail_url, width: 640, height: 360))
        }
    }

    // MARK: Chat

    /// Image addresses by `set/version`, as in the `badges` tag of a chat message.
    public func badges(channelID: String) async throws -> [String: URL] {
        struct Body: Decodable {
            struct Version: Decodable { let id: String, image_url_2x: URL }
            let set_id: String, versions: [Version]
        }
        async let global: Page<Body> = get("chat/badges/global", [])
        async let channel: Page<Body> = get("chat/badges", [("broadcaster_id", channelID)])
        var badges: [String: URL] = [:]
        // The channel's own sub badges replace the global ones.
        for set in try await global.data.elements + channel.data.elements {
            for version in set.versions { badges["\(set.set_id)/\(version.id)"] = version.image_url_2x }
        }
        return badges
    }

    public func sendMessage(_ text: String, channelID: String) async throws {
        struct Body: Decodable {
            struct Reason: Decodable { let message: String }
            let is_sent: Bool, drop_reason: Reason?
        }
        let json = try JSONEncoder().encode(
            ["broadcaster_id": channelID, "sender_id": token.userID, "message": text])
        let page: Page<Body> = try await send("POST", "chat/messages", [], json)
        if let result = page.data.elements.first, !result.is_sent {
            throw HTTPError(status: 200, message: result.drop_reason?.message ?? "Twitch did not accept the message")
        }
    }

    // MARK: Requests

    private struct Page<Element: Decodable & Sendable>: Decodable, Sendable {
        struct Pagination: Decodable { let cursor: String? }
        let data: Items
        let pagination: Pagination?

        struct Items: Decodable, Sendable {
            let elements: [Element]
            init(from decoder: Decoder) throws { elements = try LossyArray<Element>(from: decoder).elements }
        }
    }

    private struct StreamBody: Decodable {
        let user_id: String, user_login: String, user_name: String, game_name: String, title: String
        let viewer_count: Int, started_at: String, thumbnail_url: String
        let language: String?

        var stream: LiveStream {
            return LiveStream(
                channel: Channel(id: user_id, login: user_login, name: user_name), title: title, game: game_name,
                viewers: viewer_count, startedAt: TwitchAPI.date(started_at),
                thumbnailURL: TwitchAPI.image(thumbnail_url, width: 640, height: 360), language: language ?? "")
        }
    }

    private static func date(_ text: String) -> Date? { try? Date(text, strategy: .iso8601) }

    /// Fills in the size, which Twitch writes as `{width}` or `%{width}`.
    private static func image(_ template: String, width: Int, height: Int) -> URL? {
        let text = template.replacing("%{", with: "{")
            .replacing("{width}", with: "\(width)").replacing("{height}", with: "\(height)")
        return text.isEmpty ? nil : URL(string: text)
    }

    /// Reads e.g. `6h2m30s`.
    static func duration(_ text: String) -> TimeInterval {
        text.matches(of: /(\d+)([hms])/).reduce(0) { sum, match in
            sum + (Double(match.1) ?? 0) * (match.2 == "h" ? 3600 : match.2 == "m" ? 60 : 1)
        }
    }

    private func get<T: Decodable & Sendable>(_ path: String, _ query: [(String, String)]) async throws -> T {
        try await send("GET", path, query, nil)
    }

    private func send<T: Decodable & Sendable>(
        _ method: String, _ path: String, _ query: [(String, String)], _ json: Data?
    ) async throws -> T {
        var request = URLRequest(url: HTTP.url("https://api.twitch.tv/helix/\(path)", query))
        request.httpMethod = method
        request.httpBody = json
        request.setValue(TwitchAuth.clientID, forHTTPHeaderField: "Client-Id")
        if json != nil { request.setValue("application/json", forHTTPHeaderField: "Content-Type") }

        let used = token
        request.setValue("Bearer \(used.accessToken)", forHTTPHeaderField: "Authorization")
        do {
            return try JSONDecoder().decode(T.self, from: await HTTP.checked(request, transport))
        } catch let error as HTTPError where error.status == 401 {
            let renewed = try await renew(used)
            request.setValue("Bearer \(renewed.accessToken)", forHTTPHeaderField: "Authorization")
            return try JSONDecoder().decode(T.self, from: await HTTP.checked(request, transport))
        }
    }

    /// A refresh token works only once, so requests failing at the same time share one refresh.
    private func renew(_ old: LoginToken) async throws -> LoginToken {
        if token.accessToken != old.accessToken { return token }
        if let refreshing { return try await refreshing.value }
        let task = Task { [auth] in
            do {
                return try await auth.refresh(old)
            } catch let error as HTTPError where error.status == 400 || error.status == 401 {
                throw LoginExpired()
            }
        }
        refreshing = task
        defer { refreshing = nil }
        let renewed = try await task.value
        token = renewed
        onNewToken(renewed)
        return renewed
    }
}
