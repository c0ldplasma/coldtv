import ColdTVCore
import SwiftUI

/// Twitch lets no other app follow channels, so this hands over to the phone, and notices when it's done.
struct FollowView: View {
    let channel: Channel
    let api: TwitchAPI
    let wasFollowing: Bool
    let onChange: (Bool) -> Void

    @Environment(\.dismiss) private var dismiss

    var body: some View {
        HStack(spacing: 100) {
            VStack(alignment: .leading, spacing: 30) {
                Text(wasFollowing ? "Unfollow \(channel.name)" : "Follow \(channel.name)").font(.title2.bold())
                Text(
                    wasFollowing
                        ? "Scan the code with your phone and unfollow the channel there. This page closes by itself."
                        : "Scan the code with your phone and follow the channel there. This page closes by itself."
                )
                .foregroundStyle(.secondary)
                Button("Cancel") { dismiss() }
            }
            .frame(width: 760, alignment: .leading)
            QRCode(text: "https://www.twitch.tv/\(channel.login)")
        }
        .screenBackground()
        .task {
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(3))
                if let isFollowing = try? await api.isFollowing(channel), isFollowing != wasFollowing {
                    onChange(isFollowing)
                    dismiss()
                    return
                }
            }
        }
    }
}
