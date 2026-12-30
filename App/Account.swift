import ColdTVCore
import Foundation
import Security

/// The logged-in Twitch account. The token is kept in the keychain.
@Observable
final class Account {
    private(set) var api: TwitchAPI?
    private(set) var login = ""
    private var token: LoginToken?

    init() {
        if let token = Keychain.load() { use(token) }
    }

    func logIn(_ token: LoginToken) {
        Keychain.save(token)
        use(token)
    }

    func logOut() {
        Keychain.delete()
        if let token {
            // It never expires by itself. Without a connection it stays valid, but is gone from this TV.
            Task { try? await TwitchAuth().revoke(token) }
        }
        token = nil
        api = nil
    }

    private func use(_ token: LoginToken) {
        self.token = token
        login = token.login
        api = TwitchAPI(token: token) { Keychain.save($0) }
    }
}

/// Kept for all channels, because a new session often starts with an ad.
nonisolated let streamSessions = StreamSessionStore { Keychain.load()?.accessToken }

nonisolated private enum Keychain {
    /// Not "twitch": that was a login of ColdChat's, which Twitch refuses for video.
    private static var query: [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: "com.plasmari.coldtv", kSecAttrAccount: "twitch-tv"]
    }

    static func load() -> LoginToken? {
        var result: CFTypeRef?
        let query = self.query.merging([kSecReturnData: true]) { $1 }
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess, let data = result as? Data else {
            return nil
        }
        return try? JSONDecoder().decode(LoginToken.self, from: data)
    }

    static func save(_ token: LoginToken) {
        guard let data = try? JSONEncoder().encode(token) else { return }
        let values = [kSecValueData: data, kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlock] as [CFString: Any]
        if SecItemUpdate(query as CFDictionary, values as CFDictionary) == errSecItemNotFound {
            SecItemAdd(query.merging(values) { $1 } as CFDictionary, nil)
        }
    }

    static func delete() {
        SecItemDelete(query as CFDictionary)
    }
}
