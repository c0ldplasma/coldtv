import Foundation
import Testing

/// A test case from `Spec/<area>/fixtures/`, which the Samsung app has to pass as well.
struct FixtureCase<Input: Decodable & Sendable, Expect: Decodable & Sendable>: Decodable, Sendable,
    CustomTestStringConvertible
{
    let name: String
    let input: Input
    let expect: Expect

    var testDescription: String { name }
}

enum Fixtures {
    private struct File<Input: Decodable & Sendable, Expect: Decodable & Sendable>: Decodable {
        let cases: [FixtureCase<Input, Expect>]
    }

    static func cases<Input, Expect>(_ key: String, _: Input.Type, _: Expect.Type) -> [FixtureCase<Input, Expect>] {
        let parts = key.split(separator: "/")
        let root = URL(filePath: #filePath).appending(path: "../../../../Spec").standardized
        let url = root.appending(path: "\(parts[0])/fixtures/\(parts[1]).json")
        do {
            return try JSONDecoder().decode(File<Input, Expect>.self, from: Data(contentsOf: url)).cases
        } catch {
            fatalError("\(url.path()): \(error)")
        }
    }
}

/// Any JSON, for what a test passes on as it is.
enum JSONValue: Codable, Equatable, Sendable {
    case null, bool(Bool), number(Double), string(String), array([JSONValue]), object([String: JSONValue])

    init(from decoder: Decoder) throws {
        let value = try decoder.singleValueContainer()
        if value.decodeNil() {
            self = .null
        } else if let bool = try? value.decode(Bool.self) {
            self = .bool(bool)
        } else if let number = try? value.decode(Double.self) {
            self = .number(number)
        } else if let string = try? value.decode(String.self) {
            self = .string(string)
        } else if let array = try? value.decode([JSONValue].self) {
            self = .array(array)
        } else {
            self = .object(try value.decode([String: JSONValue].self))
        }
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        switch self {
        case .null: try container.encodeNil()
        case .bool(let value): try container.encode(value)
        case .number(let value): try container.encode(value)
        case .string(let value): try container.encode(value)
        case .array(let value): try container.encode(value)
        case .object(let value): try container.encode(value)
        }
    }
}
