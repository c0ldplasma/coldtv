import ColdTVCore
import SwiftUI

/// Loads something for a screen, and logs out when the login has expired.
@Observable
final class Loader<Value> {
    private(set) var value: Value?
    private(set) var error: String?
    private(set) var loadedAt = Date.now

    func load(_ account: Account, _ request: () async throws -> Value) async {
        do {
            let new = try await request()
            guard !Task.isCancelled else { return }
            value = new
            loadedAt = .now
            error = nil
        } catch is LoginExpired {
            account.logOut()
        } catch where !Task.isCancelled {
            self.error = error.text
        } catch {}
    }
}

/// Shown while there is nothing else to show.
struct LoadingOverlay: View {
    let isLoaded: Bool
    let error: String?
    /// The text for an empty result, nil if it has something.
    let empty: String?

    var body: some View {
        if let error, !isLoaded || empty != nil {
            Text(error).foregroundStyle(.secondary)
        } else if !isLoaded {
            ProgressView()
        } else if let empty {
            Text(empty).foregroundStyle(.secondary)
        }
    }
}
