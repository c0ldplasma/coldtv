import Foundation
import Testing

@testable import ColdTVCore

/// The channel all cases in `Spec/chat` are in.
private let assets = ChatAssets(
    emotes: [
        "Kappa": Emote(name: "Kappa", url: URL(string: "https://e/kappa")!),
        "TopHat": Emote(name: "TopHat", url: URL(string: "https://e/hat")!, isOverlay: true),
    ], badges: ["subscriber/3": URL(string: "https://b/3")!], ownLogin: "coldfan")

private struct IRC: Decodable, Equatable {
    let tags: [String: String], prefix: String?, command: String, parameters: [String]
}

private struct Token: Decodable, Equatable {
    var text: String?, mention: String?, emote: [String]?

    init(_ token: ChatToken) {
        switch token {
        case .text(let value): text = value
        case .mention(let value): mention = value
        case .emote(let stack): emote = stack.map(\.url.absoluteString)
        }
    }
}

private struct TokensInput: Decodable { let text: String, emotes: String }

private struct Message: Decodable, Equatable {
    let author: String, color: String, badges: [String], replyTo: String?, notice: String?, isAction: Bool
    let sentAt: Double?, tokens: [Token]

    init(_ message: ChatMessage) {
        author = message.author
        color = String(format: "#%06X", message.color)
        badges = message.badges.map(\.absoluteString)
        replyTo = message.replyTo
        notice = message.notice
        isAction = message.isAction
        sentAt = message.sentAt.map { $0.timeIntervalSince1970 * 1000 }
        tokens = message.tokens.map(Token.init)
    }
}

private struct LogInput: Decodable {
    struct Step: Decodable {
        let at: Double, event: Event?, delay: Double?
    }
    enum Event: Decodable {
        case message(String, user: String), clear(String?), delete(String)

        private enum Key: CodingKey { case message, user, clear, delete }

        init(from decoder: Decoder) throws {
            let values = try decoder.container(keyedBy: Key.self)
            if let id = try values.decodeIfPresent(String.self, forKey: .message) {
                self = .message(id, user: try values.decode(String.self, forKey: .user))
            } else if let id = try values.decodeIfPresent(String.self, forKey: .delete) {
                self = .delete(id)
            } else {
                self = .clear(try values.decode(String?.self, forKey: .clear))
            }
        }
    }
    let capacity: Int, steps: [Step]
}

private struct EmotesInput: Decodable { let service: String, body: JSONValue }
private struct EmoteExpect: Decodable, Equatable { let name: String, url: String, isOverlay: Bool }

private struct LayoutInput: Decodable { let list: String, after: JSONValue }

struct ChatTests {
    @Test(arguments: Fixtures.cases("chat/irc", String.self, IRC?.self))
    private func irc(_ c: FixtureCase<String, IRC?>) {
        let line = IRCMessage(c.input).map {
            IRC(tags: $0.tags, prefix: $0.prefix, command: $0.command, parameters: $0.parameters)
        }
        #expect(line == c.expect)
    }

    @Test(arguments: Fixtures.cases("chat/tokens", TokensInput.self, [Token].self))
    private func tokens(_ c: FixtureCase<TokensInput, [Token]>) {
        #expect(ChatParser.tokens(c.input.text, emoteTag: c.input.emotes, assets).map(Token.init) == c.expect)
    }

    @Test(arguments: Fixtures.cases("chat/message", String.self, Message?.self))
    private func message(_ c: FixtureCase<String, Message?>) throws {
        var message: Message?
        let line = try #require(IRCMessage(c.input))
        if case .message(let value)? = ChatParser.event(line, assets) { message = Message(value) }
        #expect(message == c.expect)
    }

    @Test(arguments: Fixtures.cases("chat/log", LogInput.self, [[String]].self))
    private func log(_ c: FixtureCase<LogInput, [[String]]>) throws {
        var log = ChatLog(capacity: c.input.capacity)
        var shown: [[String]] = []
        for step in c.input.steps {
            let now = Date(timeIntervalSince1970: step.at)
            switch step.event {
            case .message(let id, let user)?:
                let line = try #require(IRCMessage("@id=\(id);user-id=\(user) :x!x@x PRIVMSG #c :t"))
                let event = try #require(ChatParser.event(line, assets))
                log.add(event, now: now, delay: step.delay ?? 0)
            case .clear(let user)?: log.add(.clear(userID: user), now: now, delay: step.delay ?? 0)
            case .delete(let id)?: log.add(.delete(messageID: id), now: now, delay: step.delay ?? 0)
            case nil:
                log.advance(to: now)
                shown.append(log.messages.map(\.id))
            }
        }
        #expect(shown == c.expect)
    }

    @Test(arguments: Fixtures.cases("chat/emotes", EmotesInput.self, [EmoteExpect].self))
    private func emotes(_ c: FixtureCase<EmotesInput, [EmoteExpect]>) throws {
        let parse: [String: (Data) throws -> [Emote]] = [
            "7tvGlobal": EmoteCatalog.sevenTVGlobal, "7tvChannel": EmoteCatalog.sevenTVChannel,
            "bttvGlobal": EmoteCatalog.betterTTVGlobal, "bttvChannel": EmoteCatalog.betterTTVChannel,
            "ffz": EmoteCatalog.frankerFaceZ,
        ]
        let service = try #require(parse[c.input.service])
        let data = try JSONEncoder().encode(c.input.body)
        let emotes = try service(data)
        #expect(emotes.map { EmoteExpect(name: $0.name, url: $0.url.absoluteString, isOverlay: $0.isOverlay) } == c.expect)
    }

    @Test(arguments: Fixtures.cases("chat/layout", LayoutInput.self, JSONValue.self))
    private func layout(_ c: FixtureCase<LayoutInput, JSONValue>) throws {
        switch c.input.after {
        case .string(let name):
            let position = try #require(ChatPosition.allCases.first { "\($0)" == name })
            #expect(ChatPosition.allCases.next(after: position).map { .string("\($0)") } == c.expect)
        case .number(let value):
            let list = c.input.list == "heights" ? ChatLayout.heights : ChatLayout.backgrounds
            #expect(list.next(after: Int(value)).map { .number(Double($0)) } == c.expect)
        default: Issue.record("Unknown value")
        }
    }
}
