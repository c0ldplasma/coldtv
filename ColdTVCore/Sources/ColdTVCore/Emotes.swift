import Foundation

public struct Emote: Hashable, Sendable {
    public let name: String
    public let url: URL
    /// Drawn on top of the emote before it.
    public var isOverlay = false
}

/// The third-party emotes that work in a channel, by name.
public enum EmoteCatalog {
    /// Loads 7TV, BetterTTV and FrankerFaceZ. A service that fails is left out.
    public static func load(channelID: String, transport: @escaping Transport = HTTP.transport) async -> [String: Emote] {
        let sources: [(url: String, parse: @Sendable (Data) throws -> [Emote])] = [
            // Later ones win: channel emotes over global ones, 7TV over the others.
            ("https://api.frankerfacez.com/v1/set/global", frankerFaceZ),
            ("https://api.betterttv.net/3/cached/emotes/global", betterTTVGlobal),
            ("https://7tv.io/v3/emote-sets/global", sevenTVGlobal),
            ("https://api.frankerfacez.com/v1/room/id/\(channelID)", frankerFaceZ),
            ("https://api.betterttv.net/3/cached/users/twitch/\(channelID)", betterTTVChannel),
            ("https://7tv.io/v3/users/twitch/\(channelID)", sevenTVChannel),
        ]
        let results = await withTaskGroup(of: (Int, [Emote]).self) { group in
            for (index, source) in sources.enumerated() {
                group.addTask {
                    let request = URLRequest(url: URL(string: source.url)!)
                    let data = try? await HTTP.checked(request, transport)
                    return (index, data.flatMap { try? source.parse($0) } ?? [])
                }
            }
            return await group.reduce(into: [Int: [Emote]]()) { $0[$1.0] = $1.1 }
        }
        return sources.indices.flatMap { results[$0] ?? [] }.reduce(into: [:]) { $0[$1.name] = $1 }
    }

    public static func twitch(id: String, name: String) -> Emote {
        Emote(
            name: name, url: URL(string: "https://static-cdn.jtvnw.net/emoticons/v2/\(id)/default/dark/2.0")!)
    }

    // MARK: 7TV

    private struct SevenTVSet: Decodable {
        struct Entry: Decodable {
            struct Content: Decodable {
                struct Host: Decodable {
                    struct File: Decodable { let name: String }
                    let url: String, files: [File]
                }
                let flags: Int, host: Host
            }
            let name: String, flags: Int, data: Content
        }
        let emotes: LossyArray<Entry>?

        var list: [Emote] {
            (emotes?.elements ?? []).compactMap { entry in
                let names = entry.data.host.files.map(\.name)
                guard let file = names.contains("2x.webp") ? "2x.webp" : names.first(where: { !$0.hasSuffix("avif") }),
                    let url = URL(string: "https:\(entry.data.host.url)/\(file)")
                else { return nil }
                // The emote's own zero-width flag, or that of its entry in the set.
                return Emote(
                    name: entry.name, url: url, isOverlay: entry.data.flags & (1 << 8) != 0 || entry.flags & 1 != 0)
            }
        }
    }

    @Sendable static func sevenTVGlobal(_ data: Data) throws -> [Emote] {
        try JSONDecoder().decode(SevenTVSet.self, from: data).list
    }

    @Sendable static func sevenTVChannel(_ data: Data) throws -> [Emote] {
        struct User: Decodable { let emote_set: SevenTVSet? }
        return try JSONDecoder().decode(User.self, from: data).emote_set?.list ?? []
    }

    // MARK: BetterTTV

    private struct BetterTTVEmote: Decodable {
        let id: String, code: String

        var emote: Emote {
            Emote(
                name: code, url: URL(string: "https://cdn.betterttv.net/emote/\(id)/2x")!,
                isOverlay: Self.overlays.contains(code))
        }

        static let overlays: Set = [
            "SoSnowy", "IceCold", "SantaHat", "TopHat", "ReinDeer", "CandyCane", "cvMask", "cvHazmat",
        ]
    }

    @Sendable static func betterTTVGlobal(_ data: Data) throws -> [Emote] {
        try JSONDecoder().decode(LossyArray<BetterTTVEmote>.self, from: data).elements.map(\.emote)
    }

    @Sendable static func betterTTVChannel(_ data: Data) throws -> [Emote] {
        struct User: Decodable { let channelEmotes: LossyArray<BetterTTVEmote>, sharedEmotes: LossyArray<BetterTTVEmote> }
        let user = try JSONDecoder().decode(User.self, from: data)
        return (user.channelEmotes.elements + user.sharedEmotes.elements).map(\.emote)
    }

    // MARK: FrankerFaceZ

    @Sendable static func frankerFaceZ(_ data: Data) throws -> [Emote] {
        struct Body: Decodable {
            struct EmoteSet: Decodable { let emoticons: LossyArray<Item> }
            struct Item: Decodable { let name: String, modifier: Bool, modifier_flags: Int?, urls: [String: String] }
            let sets: [String: EmoteSet]
        }
        return try JSONDecoder().decode(Body.self, from: data).sets.values.flatMap(\.emoticons.elements).compactMap {
            // Hidden modifiers are effects on another emote (flip, grow, …), which aren't supported.
            if $0.modifier, ($0.modifier_flags ?? 0) & 1 != 0 { return nil }
            guard let url = ($0.urls["2"] ?? $0.urls["1"]).flatMap({ URL(string: $0) }) else { return nil }
            return Emote(name: $0.name, url: url, isOverlay: $0.modifier)
        }
    }
}
