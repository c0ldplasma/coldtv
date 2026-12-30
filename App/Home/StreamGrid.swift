import ColdTVCore
import SwiftUI

/// A grid of live channels that keeps itself up to date.
struct StreamGrid: View {
    let empty: String
    @Binding var screen: Screen?
    /// Gets the languages to show, none for all.
    let load: (Set<String>) async throws -> [LiveStream]

    @Environment(Account.self) private var account
    @Environment(\.scenePhase) private var scenePhase
    @AppStorage("languages") private var languageText = ""
    @State private var streams = Loader<[LiveStream]>()

    private struct Trigger: Equatable {
        let languages: String, isVisible: Bool
    }

    var body: some View {
        ScrollView {
            LanguageMenu(text: $languageText).frame(maxWidth: .infinity, alignment: .trailing).focusSection()
            LazyVGrid(columns: .streams, spacing: 56) {
                ForEach(streams.value ?? []) { stream in
                    StreamCard(stream: stream, loadedAt: streams.loadedAt, screen: $screen)
                }
            }
            .padding(.vertical, 30)
            .focusSection()
        }
        .scrollClipDisabled()
        .overlay {
            LoadingOverlay(
                isLoaded: streams.value != nil, error: streams.error,
                empty: streams.value?.isEmpty == true ? emptyText : nil)
        }
        .screenBackground()
        .task(id: Trigger(languages: languageText, isVisible: screen == nil && scenePhase == .active)) {
            guard screen == nil, scenePhase == .active else { return }
            while !Task.isCancelled {
                await streams.load(account) { try await load(StreamLanguage.selection(languageText)) }
                try? await Task.sleep(for: .seconds(60))
            }
        }
    }

    private var emptyText: String { languageText.isEmpty ? empty : String(localized: "Nobody is live in the selected languages") }
}

extension [GridItem] {
    static var streams: [GridItem] { Array(repeating: GridItem(.flexible(), spacing: Design.columnSpacing, alignment: .top), count: Design.streamColumns) }
}

/// Chooses any number of languages.
private struct LanguageMenu: View {
    @Binding var text: String

    var body: some View {
        let selection = StreamLanguage.selection(text)
        Menu {
            Button("All languages", systemImage: selection.isEmpty ? "checkmark" : "globe") { text = "" }
            ForEach(StreamLanguage.codes, id: \.self) { code in
                Toggle(
                    StreamLanguage.name(code),
                    isOn: Binding {
                        selection.contains(code)
                    } set: { isOn in
                        text = StreamLanguage.text(isOn ? selection.union([code]) : selection.subtracting([code]))
                    })
            }
        } label: {
            Label(
                selection.isEmpty
                    ? String(localized: "All languages") : selection.map(StreamLanguage.name).sorted().joined(separator: ", "),
                systemImage: "globe")
        }
    }
}

struct StreamCard: View {
    let stream: LiveStream
    let loadedAt: Date
    @Binding var screen: Screen?

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Button { screen = .live(stream) } label: {
                AsyncImage(url: thumbnail) { image in
                    image.resizable()
                } placeholder: {
                    Color.raised
                }
                .aspectRatio(16 / 9, contentMode: .fit)
                .overlay(alignment: .bottomLeading) {
                    if let viewers = stream.viewers {
                        Label(viewers.formatted(.number.notation(.compactName)), systemImage: "circle.fill")
                            .labelStyle(ViewersStyle())
                            .padding(12)
                    }
                }
            }
            .buttonStyle(CardStyle())
            // With a long press.
            .contextMenu {
                Button("Go to channel", systemImage: "person.crop.circle") { screen = .channel(stream.channel) }
            }
            .accessibilityLabel("\(stream.channel.name), \(stream.game)")

            VStack(alignment: .leading, spacing: 2) {
                Text(stream.channel.name).font(.headline)
                Text(stream.title).font(.caption)
                Text(stream.game).font(.caption).foregroundStyle(.secondary)
            }
            .lineLimit(1)
        }
    }

    /// Twitch replaces the picture under the same address, so the time keeps an old one out of the cache.
    private var thumbnail: URL? {
        stream.thumbnailURL?.appending(queryItems: [
            URLQueryItem(name: "t", value: "\(Int(loadedAt.timeIntervalSince1970) / 60)")
        ])
    }

    private struct ViewersStyle: LabelStyle {
        func makeBody(configuration: Configuration) -> some View {
            HStack(spacing: 8) {
                configuration.icon.font(.system(size: 12)).foregroundStyle(.red)
                configuration.title.font(.system(size: 22, weight: .semibold))
            }
            .padding(.horizontal, 12).padding(.vertical, 5)
            .background(.black.opacity(0.7), in: .capsule)
        }
    }
}
