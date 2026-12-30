import ColdTVCore
import Foundation

@Observable
final class ChatModel {
    let channel: Channel
    private(set) var messages: [ChatMessage] = []
    private(set) var isConnected = false
    private(set) var sendError: String?

    @ObservationIgnored private let api: TwitchAPI
    @ObservationIgnored private var assets = ChatAssets()
    @ObservationIgnored private var log = ChatLog()

    init(channel: Channel, api: TwitchAPI) {
        self.channel = channel
        self.api = api
    }

    /// Reads the chat until the task is cancelled. New messages wait for `delay`, the latency of the video.
    func run(delay: @escaping () -> TimeInterval) async {
        async let emotes = EmoteCatalog.load(channelID: channel.id)
        // Badges are decoration; the chat works without them.
        async let badges = try? api.badges(channelID: channel.id)
        assets = ChatAssets(emotes: await emotes, badges: await badges ?? [:], ownLogin: await api.token.login)

        let display = Task { await show() }
        defer { display.cancel() }
        await read(delay)
    }

    func send(_ text: String) async {
        let text = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        do {
            try await api.sendMessage(text, channelID: channel.id)
            sendError = nil
        } catch {
            sendError = error.text
        }
    }

    private func read(_ delay: () -> TimeInterval) async {
        for await update in ChatConnection(login: channel.login).updates() {
            switch update {
            case .connected:
                isConnected = true
                // Fills the gap after a reconnect too; the log drops messages it already has.
                for line in await ChatConnection.history(login: channel.login) { add(line, delay: 0) }
            case .disconnected: isConnected = false
            case .line(let line): add(line, delay: delay())
            }
        }
    }

    private func add(_ line: IRCMessage, delay: TimeInterval) {
        if let event = ChatParser.event(line, assets) { log.add(event, now: .now, delay: delay) }
    }

    /// Updates the screen a few times a second at most, however busy the chat is.
    private func show() async {
        while !Task.isCancelled {
            if log.advance(to: .now) { messages = log.messages }
            try? await Task.sleep(for: .milliseconds(250))
        }
    }
}
