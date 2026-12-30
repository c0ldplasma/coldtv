import ColdTVCore
import SwiftUI

/// A channel's page, live or not, with its past broadcasts.
struct ChannelView: View {
    let channel: Channel
    let api: TwitchAPI
    /// Opened from its running stream, to which "Watch live" then goes back.
    var isWatchingLive = false

    @Environment(\.dismiss) private var dismiss
    @Environment(Account.self) private var account
    @State private var profile = Loader<ChannelProfile>()
    @State private var videos = Loader<[Video]>()
    @State private var isFollowing: Bool?
    @State private var showsFollow = false
    @State private var screen: Screen?
    @State private var progress = VideoProgress.load()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 50) {
                header.focusSection()
                Text("Past broadcasts").font(.headline)
                LazyVGrid(columns: .streams, spacing: 56) {
                    ForEach(videos.value ?? []) { VideoCard(video: $0, progress: progress, screen: $screen) }
                }
                .focusSection()
                if videos.value == nil || videos.value?.isEmpty == true {
                    LoadingOverlay(
                        isLoaded: videos.value != nil, error: videos.error, empty: String(localized: "This channel has no past broadcasts")
                    )
                    .frame(maxWidth: .infinity)
                }
            }
            .padding(.vertical, 40)
        }
        .scrollClipDisabled()
        .screenBackground()
        .task { await profile.load(account) { try await api.profile(channel) } }
        .task { await videos.load(account) { try await api.videos(channel) } }
        .task { isFollowing = try? await api.isFollowing(channel) }
        .onChange(of: screen) { progress = VideoProgress.load() }
        .presents($screen, api: api)
        .fullScreenCover(isPresented: $showsFollow) {
            FollowView(channel: channel, api: api, wasFollowing: isFollowing ?? false) { isFollowing = $0 }
        }
    }

    private var header: some View {
        HStack(spacing: 50) {
            Avatar(url: profile.value?.info.avatarURL, size: Design.profileAvatar)
            VStack(alignment: .leading, spacing: 14) {
                Text(channel.name).font(.title2.bold())
                if let error = profile.error { Text(error).foregroundStyle(.secondary) }
                if let followers = profile.value?.followers {
                    Text("\(followers.formatted()) followers").font(.caption).foregroundStyle(.secondary)
                }
                if let description = profile.value?.description, !description.isEmpty {
                    Text(description).font(.caption).lineLimit(3)
                }
                HStack(spacing: 30) {
                    if let stream = profile.value?.stream {
                        Button("Watch live", systemImage: "play.fill") {
                            if isWatchingLive { dismiss() } else { screen = .live(stream) }
                        }
                    }
                    Button(isFollowing == true ? "Following" : "Follow", systemImage: isFollowing == true ? "heart.fill" : "heart") {
                        showsFollow = true
                    }
                    if profile.value != nil {
                        Text(status).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                    }
                }
            }
            Spacer(minLength: 0)
        }
    }

    private var status: String {
        guard let stream = profile.value?.stream else { return String(localized: "Offline") }
        return [stream.game, stream.title].filter { !$0.isEmpty }.joined(separator: " · ")
    }
}
