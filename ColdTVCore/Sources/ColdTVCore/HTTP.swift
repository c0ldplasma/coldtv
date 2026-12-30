import Foundation

public struct HTTPError: Error, LocalizedError, Equatable {
    public let status: Int
    public let message: String

    public var errorDescription: String? { message.isEmpty ? "Request failed (\(status))" : "\(message) (\(status))" }
}

/// Sends a request and returns the body with its status. Replaceable in tests.
public typealias Transport = @Sendable (URLRequest) async throws -> (Data, Int)

public enum HTTP {
    public static let transport: Transport = { request in
        let (data, response) = try await session.data(for: request)
        return (data, (response as? HTTPURLResponse)?.statusCode ?? 0)
    }

    private static let session: URLSession = {
        let configuration = URLSessionConfiguration.default
        configuration.timeoutIntervalForRequest = 10
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: configuration)
    }()

    static func checked(_ request: URLRequest, _ transport: Transport) async throws -> Data {
        let (data, status) = try await transport(request)
        guard (200..<300).contains(status) else {
            struct Body: Decodable { let message: String? }
            throw HTTPError(status: status, message: (try? JSONDecoder().decode(Body.self, from: data))?.message ?? "")
        }
        return data
    }

    static func form(_ url: String, _ fields: [String: String]) -> URLRequest {
        var request = URLRequest(url: URL(string: url)!)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.httpBody = Data(fields.map { "\(escape($0.key))=\(escape($0.value))" }.joined(separator: "&").utf8)
        return request
    }

    static func url(_ base: String, _ query: [(String, String)]) -> URL {
        let text = query.map { "\(escape($0.0))=\(escape($0.1))" }.joined(separator: "&")
        return URL(string: text.isEmpty ? base : "\(base)?\(text)")!
    }

    /// Escapes everything but unreserved characters: `URLComponents` leaves `+` alone, which servers read as a space.
    private static func escape(_ text: String) -> String {
        let unreserved = CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~")
        return text.addingPercentEncoding(withAllowedCharacters: unreserved) ?? ""
    }
}

/// Decodes an array and skips the elements that don't decode, so one odd emote doesn't lose all the others.
struct LossyArray<Element: Decodable>: Decodable {
    let elements: [Element]

    private struct Skip: Decodable {}

    init(from decoder: Decoder) throws {
        var container = try decoder.unkeyedContainer()
        var elements: [Element] = []
        while !container.isAtEnd {
            if let element = try? container.decode(Element.self) {
                elements.append(element)
            } else {
                _ = try container.decode(Skip.self)
            }
        }
        self.elements = elements
    }
}
