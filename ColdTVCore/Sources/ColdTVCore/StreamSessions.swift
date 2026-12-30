import Foundation

/// One channel's viewing sessions at Twitch, by player type.
///
/// On many channels every new session starts with an ad, whose time passes from when the session is opened. So they are
/// worth keeping.
public actor StreamSessions {
    /// The only type for which Twitch leaves out the ads when the viewer is logged in.
    static let playerWithLogin = "autoplay"

    public nonisolated let login: String
    nonisolated let accessToken: String?
    nonisolated let transport: Transport
    private let access: PlaybackAccess
    private var opening: [String: Task<[StreamVariant], Error>] = [:]
    private var opened: [String: [StreamVariant]] = [:]

    public init(login: String, accessToken: String? = nil, transport: @escaping Transport = HTTP.transport) {
        self.login = login
        self.accessToken = accessToken
        self.transport = transport
        self.access = PlaybackAccess(transport: transport)
    }

    /// The qualities of the session, which is opened if there is none. A type can have a second one with `-backup`.
    func variants(_ player: String) async throws -> [StreamVariant] {
        if let variants = opened[player] { return variants }
        let task: Task<[StreamVariant], Error>
        if let running = opening[player] {
            task = running
        } else {
            let type = player.replacingOccurrences(of: "-backup", with: "")
            let accessToken = player == Self.playerWithLogin ? accessToken : nil
            task = Task { [access, login] in
                try await access.variants(access.masterURL(.live(login: login), playerType: type, accessToken: accessToken))
            }
            opening[player] = task
        }
        do {
            let variants = try await task.value
            if opening[player] == task { opened[player] = variants }
            return variants
        } catch {
            if opening[player] == task { close(player) }
            throw error
        }
    }

    /// The qualities of a session that is open already.
    func known(_ player: String) -> [StreamVariant] { opened[player] ?? [] }

    func close(_ player: String) {
        opening[player] = nil
        opened[player] = nil
    }
}

/// Keeps the sessions of the channels that were opened last.
public actor StreamSessionStore {
    static let lifetime: TimeInterval = 10 * 60
    private static let capacity = 30

    private var entries: [(sessions: StreamSessions, usedAt: Date)] = []
    private let accessToken: @Sendable () -> String?
    private let transport: Transport
    private let now: @Sendable () -> Date

    public init(
        accessToken: @escaping @Sendable () -> String?, transport: @escaping Transport = HTTP.transport,
        now: @escaping @Sendable () -> Date = { .now }
    ) {
        self.accessToken = accessToken
        self.transport = transport
        self.now = now
    }

    /// The channel's sessions, which are kept for a while from now on.
    public func sessions(_ login: String) -> StreamSessions {
        let now = now()
        entries.removeAll { now.timeIntervalSince($0.usedAt) >= Self.lifetime }
        let accessToken = accessToken()
        // What was opened with another login, or none, may have ads that this one doesn't get.
        let index = entries.firstIndex {
            $0.sessions.login == login && $0.sessions.accessToken == accessToken
        }
        if let index {
            entries[index].usedAt = now
            return entries[index].sessions
        }
        let sessions = StreamSessions(login: login, accessToken: accessToken, transport: transport)
        entries.append((sessions, now))
        if entries.count > Self.capacity { entries.removeFirst() }
        return sessions
    }
}
