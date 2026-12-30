import Foundation

public struct IRCMessage: Equatable, Sendable {
    public var tags: [String: String] = [:]
    public var prefix: String?
    public var command: String
    public var parameters: [String] = []

    public init?(_ line: String) {
        var rest = line[...]
        func word() -> Substring {
            let word = rest.prefix { $0 != " " }
            rest = rest.dropFirst(word.count).drop { $0 == " " }
            return word
        }
        if rest.hasPrefix("@") {
            for tag in word().dropFirst().split(separator: ";") {
                let parts = tag.split(separator: "=", maxSplits: 1, omittingEmptySubsequences: false)
                tags[String(parts[0])] = parts.count > 1 ? Self.unescape(parts[1]) : ""
            }
        }
        if rest.hasPrefix(":") { prefix = String(word().dropFirst()) }
        command = String(word())
        guard !command.isEmpty else { return nil }
        while !rest.isEmpty {
            if rest.hasPrefix(":") {
                parameters.append(String(rest.dropFirst()))
                break
            }
            parameters.append(String(word()))
        }
    }

    /// Undoes the escaping of tag values (https://ircv3.net/specs/extensions/message-tags#escaping-values).
    private static func unescape(_ value: Substring) -> String {
        guard value.contains("\\") else { return String(value) }
        var result = ""
        var iterator = value.makeIterator()
        while let character = iterator.next() {
            guard character == "\\" else {
                result.append(character)
                continue
            }
            switch iterator.next() {
            case ":": result.append(";")
            case "s": result.append(" ")
            case "r": result.append("\r")
            case "n": result.append("\n")
            case let other?: result.append(other)
            case nil: break
            }
        }
        return result
    }
}
