import ColdTVCore
import SwiftUI

/// Finds channels by name: first those that are live, below them the others.
struct SearchView: View {
    let api: TwitchAPI
    @Binding var screen: Screen?

    @Environment(Account.self) private var account
    @State private var text = ""
    @State private var results = Loader<(live: [LiveStream], offline: [ChannelInfo])>()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 30) {
                if let live = results.value?.live, !live.isEmpty {
                    Text("Live").font(.headline)
                    LazyVGrid(columns: .streams, spacing: 56) {
                        ForEach(live) { StreamCard(stream: $0, loadedAt: results.loadedAt, screen: $screen) }
                    }
                }
                if let offline = results.value?.offline, !offline.isEmpty {
                    Text("Offline").font(.headline).padding(.top, 20)
                    LazyVGrid(
                        columns: Array(repeating: GridItem(.flexible(), spacing: 40, alignment: .top), count: Design.offlineColumns), spacing: 40
                    ) {
                        ForEach(offline) { info in
                            VStack(spacing: 14) {
                                Button { screen = .channel(info.channel) } label: { Avatar(url: info.avatarURL, size: Design.avatar) }
                                    .buttonStyle(CardStyle(cornerRadius: Design.avatar / 2))
                                    .accessibilityLabel(info.channel.name)
                                Text(info.channel.name).font(.caption).lineLimit(1)
                            }
                        }
                    }
                }
            }
            .padding(.vertical, 30)
        }
        .scrollClipDisabled()
        .overlay {
            if text.isEmpty {
                Text("Search for a channel").foregroundStyle(.secondary)
            } else {
                let isEmpty = results.value.map { $0.live.isEmpty && $0.offline.isEmpty } ?? false
                LoadingOverlay(
                    isLoaded: results.value != nil, error: results.error, empty: isEmpty ? String(localized: "No channel found") : nil)
            }
        }
        .screenBackground()
        .searchable(text: $text, prompt: "Channel")
        .task(id: text) {
            // Wait for a pause in typing.
            try? await Task.sleep(for: .milliseconds(400))
            guard !Task.isCancelled else { return }
            await results.load(account) { text.isEmpty ? ([], []) : try await api.search(text) }
        }
    }
}

struct Avatar: View {
    let url: URL?
    let size: CGFloat

    var body: some View {
        AsyncImage(url: url) { $0.resizable() } placeholder: { Color.raised }
            .frame(width: size, height: size).clipShape(.circle)
    }
}
