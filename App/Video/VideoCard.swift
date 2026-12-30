import ColdTVCore
import SwiftUI

struct VideoCard: View {
    let video: Video
    let progress: WatchProgress
    @Binding var screen: Screen?

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Button { screen = .video(video, fromStart: false) } label: {
                AsyncImage(url: video.thumbnailURL) { $0.resizable() } placeholder: { Color.raised }
                    .aspectRatio(16 / 9, contentMode: .fit)
                    .overlay(alignment: .bottomLeading) {
                        Text(Duration.seconds(video.duration).formatted(.time(pattern: .hourMinuteSecond)))
                            .font(.system(size: 22, weight: .semibold)).padding(.horizontal, 12).padding(.vertical, 5)
                            .background(.black.opacity(0.7), in: .capsule).padding(12).padding(.bottom, 8)
                    }
                    .overlay(alignment: .bottomLeading) {
                        if let fraction = progress.fraction(video.id) {
                            GeometryReader { card in
                                Rectangle().fill(.accent).frame(width: card.size.width * fraction)
                            }
                            .frame(height: 8).background(.black.opacity(0.6))
                        }
                    }
            }
            .buttonStyle(CardStyle())
            // With a long press.
            .contextMenu {
                Button("Start from the beginning", systemImage: "backward.end.fill") {
                    screen = .video(video, fromStart: true)
                }
            }
            .accessibilityLabel(video.title)
            VStack(alignment: .leading, spacing: 2) {
                Text(video.title).font(.caption).lineLimit(2)
                Text(details).font(.caption).foregroundStyle(.secondary).lineLimit(1)
            }
        }
    }

    private var details: String {
        let views = String(localized: "\(video.views.formatted(.number.notation(.compactName))) views")
        return [video.createdAt?.formatted(date: .abbreviated, time: .omitted), views].compactMap(\.self)
            .joined(separator: " · ")
    }
}
