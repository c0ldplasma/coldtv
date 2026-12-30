import ColdTVCore
import SwiftUI

/// What opens on top of everything else.
enum Screen: Identifiable, Hashable {
    case live(LiveStream)
    case channel(Channel)
    case video(Video, fromStart: Bool)

    var id: Self { self }
}

extension View {
    func presents(_ screen: Binding<Screen?>, api: TwitchAPI) -> some View {
        fullScreenCover(item: screen) { screen in
            switch screen {
            case .live(let stream): PlayerView(stream: stream, api: api)
            case .channel(let channel): ChannelView(channel: channel, api: api)
            case .video(let video, let fromStart): VideoView(video: video, fromStart: fromStart)
            }
        }
    }

    /// Fills the screen with the app's background.
    func screenBackground() -> some View {
        frame(maxWidth: .infinity, maxHeight: .infinity).background(.surface, ignoresSafeAreaEdges: .all)
    }
}
