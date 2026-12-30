import Foundation

/// The signed tokens Twitch's video servers ask for. Not part of the public API: this is what its website does.
struct PlaybackAccess: Sendable {
    enum Content: Sendable {
        case live(login: String)
        case video(id: String)
    }

    let transport: Transport
    let deviceID = String((0..<32).map { _ in "abcdefghijklmnopqrstuvwxyz0123456789".randomElement()! })

    /// The address of the master playlist.
    func masterURL(_ content: Content, playerType: String, accessToken: String? = nil) async throws -> URL {
        let (signature, token) = try await token(content, playerType: playerType, accessToken: accessToken)
        var query = [
            ("allow_source", "true"), ("playlist_include_framerate", "true"),
            // Only H.264: every source has it, so the player never has to change codecs around an ad.
            ("supported_codecs", "h264"), ("platform", "web"), ("p", "\(Int.random(in: 1...9_999_999))"),
            ("sig", signature), ("token", token),
        ]
        switch content {
        case .live(let login):
            // Announces segments that are still being recorded.
            query.append(("fast_bread", "true"))
            return HTTP.url("https://usher.ttvnw.net/api/channel/hls/\(login).m3u8", query)
        case .video(let id): return HTTP.url("https://usher.ttvnw.net/vod/\(id).m3u8", query)
        }
    }

    func variants(_ master: URL) async throws -> [StreamVariant] {
        do {
            let data = try await HTTP.checked(URLRequest(url: master), transport)
            let variants = M3U8.variants(String(decoding: data, as: UTF8.self))
            guard !variants.isEmpty else { throw StreamError.offline }
            return variants
        } catch let error as HTTPError where error.status == 404 {
            throw StreamError.offline
        } catch let error as HTTPError where error.status == 403 {
            throw StreamError.notAvailable
        }
    }

    private func token(
        _ content: Content, playerType: String, accessToken: String?
    ) async throws -> (signature: String, token: String) {
        guard let accessToken else { return try await request(content, playerType: playerType) }
        do {
            return try await request(content, playerType: playerType, authorization: "OAuth \(accessToken)")
        } catch let error as HTTPError where error.status == 401 {
            // Without the login it still plays, if perhaps with ads.
            return try await request(content, playerType: playerType)
        }
    }

    private func request(
        _ content: Content, playerType: String, authorization: String? = nil
    ) async throws -> (signature: String, token: String) {
        struct Body: Encodable {
            struct Variables: Encodable {
                let isLive: Bool, login: String, isVod: Bool, vodID: String, playerType: String, platform: String
            }
            struct Extensions: Encodable {
                struct Query: Encodable {
                    let version = 1
                    let sha256Hash = "ed230aa1e33e07eebb8928504583da78a5173989fadfb1ac94be06a04f3cdbe9"
                }
                let persistedQuery = Query()
            }
            let operationName = "PlaybackAccessToken"
            let variables: Variables
            let extensions = Extensions()
        }
        struct Answer: Decodable {
            struct Content: Decodable { let streamPlaybackAccessToken: Token?, videoPlaybackAccessToken: Token? }
            struct Token: Decodable { let signature: String, value: String }
            let data: Content?
        }
        let platform = playerType == "autoplay" ? "android" : "web"
        let variables: Body.Variables =
            switch content {
            case .live(let login):
                .init(isLive: true, login: login, isVod: false, vodID: "", playerType: playerType, platform: platform)
            case .video(let id):
                .init(isLive: false, login: "", isVod: true, vodID: id, playerType: playerType, platform: platform)
            }
        var request = URLRequest(url: URL(string: "https://gql.twitch.tv/gql")!)
        request.httpMethod = "POST"
        // The id of Twitch's own website.
        request.setValue("kimne78kx3ncx6brgo4mv6wki5h1ko", forHTTPHeaderField: "Client-ID")
        request.setValue(deviceID, forHTTPHeaderField: "X-Device-Id")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(authorization, forHTTPHeaderField: "Authorization")
        request.httpBody = try JSONEncoder().encode(Body(variables: variables))
        let answer = try JSONDecoder().decode(Answer.self, from: await HTTP.checked(request, transport))
        guard let token = answer.data?.streamPlaybackAccessToken ?? answer.data?.videoPlaybackAccessToken else {
            throw StreamError.offline
        }
        return (token.signature, token.value)
    }
}

public enum VideoSource {
    /// A playlist address AVPlayer can play. Past broadcasts come without ads.
    public static func url(videoID: String, transport: @escaping Transport = HTTP.transport) async throws -> URL {
        let access = PlaybackAccess(transport: transport)
        let url = try await access.masterURL(.video(id: videoID), playerType: "site")
        // Tells apart what can't be watched, e.g. videos for subscribers only.
        do {
            _ = try await access.variants(url)
        } catch StreamError.offline {
            throw StreamError.videoGone
        }
        return url
    }
}
