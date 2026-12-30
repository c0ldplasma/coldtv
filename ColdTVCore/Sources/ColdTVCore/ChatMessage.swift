import Foundation

public enum ChatToken: Hashable, Sendable {
    case text(String)
    case mention(String)
    /// An emote with those drawn on top of it.
    case emote([Emote])
}

public struct ChatMessage: Identifiable, Hashable, Sendable {
    public let id: String
    public let userID: String
    public let author: String
    /// The author's name color, 0xRRGGBB, light enough for a dark background.
    public let color: UInt32
    public let badges: [URL]
    public let tokens: [ChatToken]
    /// Written with `/me`.
    public let isAction: Bool
    public let replyTo: String?
    /// What Twitch announces with or instead of a message, like a sub or a raid.
    public let notice: String?
    public let sentAt: Date?
}

public enum ChatEvent: Hashable, Sendable {
    case message(ChatMessage)
    /// A timeout or ban, or with nil all messages.
    case clear(userID: String?)
    case delete(messageID: String)
}

/// What messages need to be drawn: the channel's badges and emotes, and the viewer's own name for mentions.
public struct ChatAssets: Sendable {
    public var emotes: [String: Emote]
    public var badges: [String: URL]
    public var ownLogin: String

    public init(emotes: [String: Emote] = [:], badges: [String: URL] = [:], ownLogin: String = "") {
        self.emotes = emotes
        self.badges = badges
        self.ownLogin = ownLogin
    }
}

public enum ChatParser {
    public static func event(_ line: IRCMessage, _ assets: ChatAssets) -> ChatEvent? {
        switch line.command {
        case "PRIVMSG", "USERNOTICE": message(line, assets).map(ChatEvent.message)
        case "CLEARCHAT": .clear(userID: line.tags["target-user-id"])
        case "CLEARMSG": line.tags["target-msg-id"].map(ChatEvent.delete)
        default: nil
        }
    }

    private static func message(_ line: IRCMessage, _ assets: ChatAssets) -> ChatMessage? {
        let tags = line.tags
        guard let id = tags["id"] else { return nil }
        var text = line.parameters.dropFirst().first ?? ""
        let actionStart = "\u{1}ACTION "
        let isAction = text.hasPrefix(actionStart)
        if isAction { text = String(text.dropFirst(actionStart.count).drop { $0 == "\u{1}" }.prefix { $0 != "\u{1}" }) }

        let replyTo = tags["reply-parent-display-name"].flatMap { $0.isEmpty ? nil : $0 }
        var tokens = self.tokens(text, emoteTag: tags["emotes"] ?? "", assets)
        // A reply starts with the name it answers, which is shown above the message already.
        if replyTo != nil, case .text(let first)? = tokens.first, first.hasPrefix("@") { tokens.removeFirst() }
        if replyTo != nil, case .mention? = tokens.first { tokens.removeFirst() }

        let login = tags["login"] ?? line.prefix.map { String($0.prefix { $0 != "!" }) } ?? ""
        let name = tags["display-name"].flatMap { $0.isEmpty ? nil : $0 } ?? login
        // Names in e.g. Japanese don't tell who it is without the login.
        let author = name.lowercased() == login.lowercased() || login.isEmpty ? name : "\(name) (\(login))"
        return ChatMessage(
            id: id, userID: tags["user-id"] ?? "", author: author,
            color: NameColor.readable(tags["color"] ?? "", name: login),
            badges: (tags["badges"] ?? "").split(separator: ",").compactMap { assets.badges[String($0)] },
            tokens: tokens, isAction: isAction, replyTo: replyTo,
            notice: tags["system-msg"].flatMap { $0.isEmpty ? nil : $0 },
            sentAt: tags["tmi-sent-ts"].flatMap(Double.init).map { Date(timeIntervalSince1970: $0 / 1000) })
    }

    static func tokens(_ text: String, emoteTag: String, _ assets: ChatAssets) -> [ChatToken] {
        // Twitch counts emote positions in Unicode scalars.
        let scalars = Array(text.unicodeScalars)
        var twitchEmotes: [Int: (end: Int, id: String)] = [:]
        for part in emoteTag.split(separator: "/") {
            let pieces = part.split(separator: ":", maxSplits: 1)
            guard pieces.count == 2 else { continue }
            for range in pieces[1].split(separator: ",") {
                let bounds = range.split(separator: "-").compactMap { Int($0) }
                guard bounds.count == 2, bounds[0] <= bounds[1], bounds[1] < scalars.count else { continue }
                twitchEmotes[bounds[0]] = (bounds[1], String(pieces[0]))
            }
        }

        var tokens: [ChatToken] = []
        var word = String.UnicodeScalarView()
        func add(_ emote: Emote) {
            if emote.isOverlay, case .emote(let stack)? = tokens.last {
                tokens[tokens.count - 1] = .emote(stack + [emote])
            } else {
                tokens.append(.emote([emote]))
            }
        }
        func endWord() {
            // Some clients add invisible tag characters to get around the duplicate message check.
            let text = String(word.filter { $0.value != 0xE0000 })
            word = .init()
            guard !text.isEmpty else { return }
            if let emote = assets.emotes[text] {
                add(emote)
            } else if !assets.ownLogin.isEmpty,
                text.lowercased().trimmingCharacters(in: CharacterSet(charactersIn: "@,.!?:")) == assets.ownLogin
            {
                tokens.append(.mention(text))
            } else {
                tokens.append(.text(text))
            }
        }

        var index = 0
        while index < scalars.count {
            if let emote = twitchEmotes[index] {
                endWord()
                var name = String.UnicodeScalarView()
                name.append(contentsOf: scalars[index...emote.end])
                add(EmoteCatalog.twitch(id: emote.id, name: String(name)))
                index = emote.end + 1
                continue
            }
            if scalars[index] == " " { endWord() } else { word.append(scalars[index]) }
            index += 1
        }
        endWord()
        return tokens
    }
}

enum NameColor {
    /// Twitch's default name colors, for users who haven't chosen one.
    private static let defaults: [UInt32] = [
        0xFF7F50, 0x9ACD32, 0xFF4500, 0x2E8B57, 0xDAA520, 0xD2691E, 0x5F9EA0, 0x1E90FF, 0xFF69B4, 0x8A2BE2, 0x00FF7F,
    ]

    static func readable(_ hex: String, name: String) -> UInt32 {
        let sum = name.unicodeScalars.reduce(0) { $0 + Int($1.value) }
        var channels = channels(UInt32(hex.dropFirst(), radix: 16) ?? defaults[sum % defaults.count])
        // Mix in white until the color stands out from the dark chat.
        while 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2] < 115 {
            channels = channels.map { $0 + (255 - $0) * 0.1 }
        }
        return channels.reduce(0) { $0 << 8 | UInt32($1.rounded()) }
    }

    private static func channels(_ color: UInt32) -> [Double] {
        [16, 8, 0].map { Double(color >> $0 & 0xFF) }
    }
}
