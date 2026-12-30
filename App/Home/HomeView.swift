import ColdTVCore
import SwiftUI

struct HomeView: View {
    let api: TwitchAPI

    @State private var screen: Screen?

    var body: some View {
        TabView {
            Tab("Following", systemImage: "heart.fill") {
                StreamGrid(empty: String(localized: "None of the channels you follow is live"), screen: $screen) {
                    try await api.followedStreams().inLanguages($0)
                }
            }
            Tab("Popular", systemImage: "flame.fill") {
                StreamGrid(empty: String(localized: "Nobody is live"), screen: $screen) { try await api.topStreams(languages: $0) }
            }
            Tab("Categories", systemImage: "square.grid.2x2.fill") {
                NavigationStack { CategoriesView(api: api, screen: $screen) }
            }
            Tab("Search", systemImage: "magnifyingglass") {
                NavigationStack { SearchView(api: api, screen: $screen) }
            }
            Tab("Settings", systemImage: "gearshape.fill") { SettingsView() }
        }
        .presents($screen, api: api)
        .announcesLiveChannels(api: api)
    }
}

private struct SettingsView: View {
    @Environment(Account.self) private var account
    @AppStorage(LiveNotices.isOnKey) private var showsNotices = true

    var body: some View {
        VStack(spacing: 40) {
            Text("Logged in as **\(account.login)**")
            Toggle("Tell me when followed channels go live", isOn: $showsNotices).frame(width: 900)
            Button("Log out", role: .destructive) { account.logOut() }
        }
        .screenBackground()
    }
}
