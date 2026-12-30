import ColdTVCore
import SwiftUI

/// Tells when a followed channel goes live, at the top right of whatever is on screen.
///
/// Uses its own window, because the player and other screens cover the main window's content. It takes no input, so
/// the remote's focus stays where it is.
@Observable
final class LiveNotices {
    static let isOnKey = "liveNotices"

    private(set) var current: LiveStream?
    @ObservationIgnored private var window: UIWindow?
    @ObservationIgnored private var tracker = LiveTracker()
    @ObservationIgnored private var queue: [LiveStream] = []

    func run(_ api: TwitchAPI) async {
        let display = Task { await show() }
        defer {
            display.cancel()
            window = nil
        }
        while !Task.isCancelled {
            // Errors show up in the lists; here the next try is soon enough.
            if let streams = try? await api.followedStreams() {
                // Also looks while switched off, so that switching it on doesn't announce old news.
                let new = tracker.update(streams, now: .now)
                queue = UserDefaults.standard.object(forKey: Self.isOnKey) as? Bool ?? true ? queue + new : []
            }
            try? await Task.sleep(for: .seconds(60))
        }
    }

    /// Shows one after the other.
    private func show() async {
        while !Task.isCancelled {
            if !queue.isEmpty {
                openWindow()
                current = queue.removeFirst()
                try? await Task.sleep(for: .seconds(7))
                current = nil
            }
            try? await Task.sleep(for: .seconds(1))
        }
    }

    private func openWindow() {
        guard window == nil,
            let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first
        else { return }
        let window = UIWindow(windowScene: scene)
        window.windowLevel = .alert
        window.isUserInteractionEnabled = false
        let controller = UIHostingController(rootView: LiveNoticeView(notices: self))
        controller.view.backgroundColor = .clear
        window.rootViewController = controller
        window.isHidden = false
        self.window = window
    }
}

private struct LiveNoticeView: View {
    let notices: LiveNotices

    var body: some View {
        VStack {
            if let stream = notices.current {
                HStack(spacing: 20) {
                    Circle().fill(.red).frame(width: 16, height: 16)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("\(stream.channel.name) is live").font(.system(size: 28, weight: .bold))
                        Text(stream.game.isEmpty ? stream.title : stream.game).font(.system(size: 22))
                            .foregroundStyle(.secondary)
                    }
                    .lineLimit(1)
                }
                .padding(.horizontal, 30).padding(.vertical, 20)
                .frame(maxWidth: 620, alignment: .leading).fixedSize(horizontal: true, vertical: false)
                .background(.raised.opacity(0.95), in: .rect(cornerRadius: .cornerRadius))
                .overlay { RoundedRectangle(cornerRadius: .cornerRadius).strokeBorder(.accent.opacity(0.5), lineWidth: 2) }
                .shadow(color: .black.opacity(0.5), radius: 20, y: 8)
                .transition(.move(edge: .trailing).combined(with: .opacity))
            }
        }
        .padding(40)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
        .ignoresSafeArea()
        .animation(.spring(duration: 0.4), value: notices.current)
        .preferredColorScheme(.dark)
    }
}

extension View {
    func announcesLiveChannels(api: TwitchAPI) -> some View { modifier(LiveAnnouncer(api: api)) }
}

private struct LiveAnnouncer: ViewModifier {
    let api: TwitchAPI

    @Environment(\.scenePhase) private var scenePhase
    @State private var notices = LiveNotices()

    func body(content: Content) -> some View {
        content.task(id: scenePhase != .background) {
            if scenePhase != .background { await notices.run(api) }
        }
    }
}
