import Foundation

public struct LoginToken: Codable, Equatable, Sendable {
    public var accessToken: String
    public var refreshToken: String
    public var userID: String
    public var login: String
}

public struct DeviceCode: Equatable, Sendable {
    public let deviceCode: String
    public let userCode: String
    public let verificationURL: URL
    public let expiresIn: Int
    public let interval: Int
}

/// The user hasn't confirmed the login in time.
public struct CodeExpired: Error {}

/// Twitch's device code login: the TV shows a code, the user confirms it on a phone or computer.
public struct TwitchAuth: Sendable {
    /// ColdChat's Twitch app. A public client: the id is no secret, and refreshing needs none either.
    public static let clientID = "y05nqtxmuntv88n98uhfz4sfpr0u17"
    static let scopes = "user:read:follows user:write:chat"

    let transport: Transport

    public init(transport: @escaping Transport = HTTP.transport) {
        self.transport = transport
    }

    public func requestCode() async throws -> DeviceCode {
        struct Body: Decodable {
            let device_code: String, user_code: String, verification_uri: URL, expires_in: Int, interval: Int
        }
        let request = HTTP.form(
            "https://id.twitch.tv/oauth2/device", ["client_id": Self.clientID, "scopes": Self.scopes])
        let body = try JSONDecoder().decode(Body.self, from: await HTTP.checked(request, transport))
        return DeviceCode(
            deviceCode: body.device_code, userCode: body.user_code, verificationURL: body.verification_uri,
            expiresIn: body.expires_in, interval: body.interval)
    }

    /// Waits until the user has confirmed the code. Throws when the code expired or the task is cancelled.
    public func waitForLogin(_ code: DeviceCode) async throws -> LoginToken {
        let deadline = Date.now.addingTimeInterval(TimeInterval(code.expiresIn))
        while true {
            try await Task.sleep(for: .seconds(max(code.interval, 1)))
            if let token = try await poll(code) { return token }
            if Date.now > deadline { throw CodeExpired() }
        }
    }

    /// The token, or nil while the user hasn't confirmed yet.
    func poll(_ code: DeviceCode) async throws -> LoginToken? {
        do {
            return try await token([
                "client_id": Self.clientID, "scopes": Self.scopes, "device_code": code.deviceCode,
                "grant_type": "urn:ietf:params:oauth:grant-type:device_code",
            ])
        } catch let error as HTTPError where error.message == "authorization_pending" {
            return nil
        } catch is URLError {
            try Task.checkCancellation()
            return nil
        }
    }

    public func refresh(_ token: LoginToken) async throws -> LoginToken {
        try await self.token([
            "client_id": Self.clientID, "grant_type": "refresh_token", "refresh_token": token.refreshToken,
        ], knownUser: token)
    }

    private func token(_ fields: [String: String], knownUser: LoginToken? = nil) async throws -> LoginToken {
        struct Body: Decodable { let access_token: String, refresh_token: String }
        struct User: Decodable { let login: String, user_id: String }
        let data = try await HTTP.checked(HTTP.form("https://id.twitch.tv/oauth2/token", fields), transport)
        let body = try JSONDecoder().decode(Body.self, from: data)
        // A refresh token works once, so the new one must be kept even if a follow-up request would fail.
        if let knownUser {
            return LoginToken(
                accessToken: body.access_token, refreshToken: body.refresh_token,
                userID: knownUser.userID, login: knownUser.login)
        }
        var request = URLRequest(url: URL(string: "https://id.twitch.tv/oauth2/validate")!)
        request.setValue("OAuth \(body.access_token)", forHTTPHeaderField: "Authorization")
        let user = try JSONDecoder().decode(User.self, from: await HTTP.checked(request, transport))
        return LoginToken(
            accessToken: body.access_token, refreshToken: body.refresh_token, userID: user.user_id, login: user.login)
    }
}
