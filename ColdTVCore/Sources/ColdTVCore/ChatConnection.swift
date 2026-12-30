import Foundation

/// Reads a channel's chat over Twitch's IRC WebSocket.
///
/// The connection is anonymous: it needs no token, and unlike a logged-in one it also gets the viewer's own messages.
/// Sending goes through `TwitchAPI.sendMessage`.
public struct ChatConnection: Sendable {
    public enum Update: Sendable {
        case connected
        case disconnected
        case line(IRCMessage)
    }

    let login: String

    public init(login: String) {
        self.login = login
    }

    /// Stays connected, reconnecting when necessary, until the task reading the stream ends.
    public func updates() -> AsyncStream<Update> {
        AsyncStream { continuation in
            let task = Task {
                var attempt = 0
                while !Task.isCancelled {
                    let started = Date.now
                    try? await run(continuation)
                    continuation.yield(.disconnected)
                    attempt = Date.now.timeIntervalSince(started) > 30 ? 0 : attempt + 1
                    try? await Task.sleep(for: .seconds(min(1 << attempt, 16)))
                }
                continuation.finish()
            }
            continuation.onTermination = { _ in task.cancel() }
        }
    }

    private func run(_ continuation: AsyncStream<Update>.Continuation) async throws {
        let socket = URLSession.shared.webSocketTask(with: URL(string: "wss://irc-ws.chat.twitch.tv:443")!)
        socket.resume()
        defer { socket.cancel(with: .goingAway, reason: nil) }
        try await withThrowingTaskGroup(of: Void.self) { group in
            group.addTask {
                for line in ["CAP REQ :twitch.tv/tags twitch.tv/commands", "NICK justinfan6969", "JOIN #\(login)"] {
                    try await socket.send(.string(line))
                }
                while true {
                    guard case .string(let text) = try await socket.receive() else { continue }
                    for line in text.split(whereSeparator: \.isNewline) {
                        guard let message = IRCMessage(String(line)) else { continue }
                        switch message.command {
                        case "PING": try await socket.send(.string("PONG :\(message.parameters.last ?? "")"))
                        case "RECONNECT": return
                        case "ROOMSTATE": continuation.yield(.connected)
                        default: continuation.yield(.line(message))
                        }
                    }
                }
            }
            // A connection can die without an error, e.g. while the Apple TV sleeps. A ping without answer ends it.
            group.addTask {
                while true {
                    try await Task.sleep(for: .seconds(20))
                    try await ping(socket)
                }
            }
            defer { group.cancelAll() }
            // Cancelling the socket is what ends a receive() or ping that hangs.
            try await withTaskCancellationHandler {
                defer { socket.cancel(with: .goingAway, reason: nil) }
                try await group.next()
            } onCancel: {
                socket.cancel(with: .goingAway, reason: nil)
            }
        }
    }

    private func ping(_ socket: URLSessionWebSocketTask) async throws {
        let timeout = Task {
            try await Task.sleep(for: .seconds(10))
            socket.cancel(with: .goingAway, reason: nil)
        }
        defer { timeout.cancel() }
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
            socket.sendPing { error in
                if let error { continuation.resume(throwing: error) } else { continuation.resume() }
            }
        }
    }

    /// The last messages from before joining, from the community service recent-messages.robotty.de.
    public static func history(login: String, transport: Transport = HTTP.transport) async -> [IRCMessage] {
        struct Body: Decodable { let messages: [String] }
        let url = HTTP.url("https://recent-messages.robotty.de/api/v2/recent-messages/\(login)", [("limit", "50")])
        guard let data = try? await HTTP.checked(URLRequest(url: url), transport),
            let body = try? JSONDecoder().decode(Body.self, from: data)
        else { return [] }
        return body.messages.compactMap(IRCMessage.init)
    }
}
