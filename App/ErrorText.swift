import ColdTVCore
import Foundation

extension Error {
    /// What to tell the user. Reasons that come from Twitch itself are in English.
    var text: String {
        let error: any Error = self
        return switch error {
        case StreamError.offline: String(localized: "The stream is offline")
        case StreamError.videoGone: String(localized: "This video no longer exists")
        case StreamError.notAvailable:
            String(localized: "Twitch does not provide this without a subscription or in your region")
        case is CodeExpired: String(localized: "The code has expired")
        case is LoginExpired: String(localized: "Your Twitch login has expired")
        case let error as HTTPError where error.message.isEmpty:
            String(localized: "Twitch reported an error (\(error.status))")
        default: localizedDescription
        }
    }
}
