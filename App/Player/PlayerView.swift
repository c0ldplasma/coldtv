import AVFoundation
import ColdTVCore
import SwiftUI

/// The chat's settings, kept between launches.
struct ChatOptions: DynamicProperty {
    @AppStorage("showsChat") var isShown = true
    @AppStorage("chatOverVideo") var isOverVideo = false
    @AppStorage("chatInSync") var isInSync = true
    @AppStorage("chatPosition") var position = ChatPosition.right
    @AppStorage("chatHeight") var height = 100
    @AppStorage("chatBackground") var background = 40
}

struct PlayerView: View {
    let stream: LiveStream
    let api: TwitchAPI

    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var scenePhase
    private var options = ChatOptions()
    @State private var model: PlayerModel
    @State private var chat: ChatModel
    @State private var showsControls = false
    @State private var screen: Screen?

    init(stream: LiveStream, api: TwitchAPI) {
        self.stream = stream
        self.api = api
        _model = State(initialValue: PlayerModel(login: stream.channel.login))
        _chat = State(initialValue: ChatModel(channel: stream.channel, api: api))
    }

    private struct Session: Equatable {
        let isActive: Bool, quality: String?, isLowLatency: Bool
    }

    /// The stream stops while the app is in the background or the channel's page is open.
    private var isActive: Bool { scenePhase != .background && screen == nil }

    var body: some View {
        HStack(spacing: 0) {
            ZStack {
                PlayerLayer(player: model.player)
                    // Next to the chat both are rounded panels; alone the video fills the screen.
                    .aspectRatio(16 / 9, contentMode: .fit)
                    .clipShape(.rect(cornerRadius: isBesideVideo ? CGFloat.cornerRadius : 0))
                message
            }
            .overlay(alignment: .topLeading) { adNotice }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            if isBesideVideo {
                ChatView(chat: chat).frame(width: Design.chatWidth).background(.raised)
                    .clipShape(.rect(cornerRadius: .cornerRadius)).padding(.leading, 20)
            }
        }
        .padding(isBesideVideo ? 20 : 0)
        .overlay { if options.isShown, options.isOverVideo { chatOverVideo } }
        .overlay {
            if showsControls {
                PlayerControls(
                    stream: stream, model: model, chat: chat, options: options, isShown: $showsControls,
                    screen: $screen)
            } else {
                // Takes the focus, so that a click anywhere brings up the controls.
                Button { showsControls = true } label: { Color.clear.contentShape(.rect) }
                    .buttonStyle(PlainStyle())
                    .accessibilityLabel("Show controls")
            }
        }
        .background(isBesideVideo ? .surface : .black)
        .ignoresSafeArea()
        .animation(.easeInOut(duration: 0.2), value: showsControls)
        .animation(.easeInOut(duration: 0.2), value: options.isShown)
        .onPlayPauseCommand { model.togglePause() }
        .onExitCommand { if showsControls { showsControls = false } else { dismiss() } }
        .onAppear { UIApplication.shared.isIdleTimerDisabled = true }
        .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
        .task(id: Session(isActive: isActive, quality: model.quality, isLowLatency: model.isLowLatency)) {
            if isActive { await model.run() }
        }
        .task(id: isActive) {
            if isActive { await chat.run { options.isInSync ? model.latency : 0 } }
        }
        .fullScreenCover(item: $screen) { _ in ChannelView(channel: stream.channel, api: api, isWatchingLive: true) }
    }

    private var isBesideVideo: Bool { options.isShown && !options.isOverVideo }

    private var chatOverVideo: some View {
        GeometryReader { screen in
            ChatView(chat: chat, hasTextShadow: options.background < 60)
                .background(.surface.opacity(Double(options.background) / 100))
                .clipShape(.rect(cornerRadius: .cornerRadius))
                .frame(width: Design.chatWidth, height: screen.size.height * CGFloat(options.height) / 100 - 60)
                .padding(30)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: options.position.alignment)
        }
    }

    @ViewBuilder private var message: some View {
        switch model.state {
        case .loading:
            VStack(spacing: 24) {
                ProgressView()
                if model.status == .waitingForAd { Text("Waiting for an ad to end") }
            }
        case .failed(let text): Text(text).padding(40)
        case .playing:
            if model.status == .waitingForAd, model.player.timeControlStatus != .playing {
                Text("Waiting for an ad to end")
            } else if model.isPaused {
                Image(systemName: "pause.fill").font(.system(size: 90))
            }
        }
    }

    @ViewBuilder private var adNotice: some View {
        if case .blockingAd(let quality) = model.status {
            Text("Blocking ad · \(quality)")
                .font(.system(size: 20)).padding(.horizontal, 14).padding(.vertical, 6)
                .background(.black.opacity(0.6), in: .capsule).padding(30)
        }
    }

    private struct PlainStyle: ButtonStyle {
        func makeBody(configuration: Configuration) -> some View { configuration.label }
    }
}

extension ChatPosition {
    fileprivate var alignment: Alignment {
        switch self {
        case .topLeft: .topLeading
        case .top: .top
        case .topRight: .topTrailing
        case .right: .trailing
        case .bottomRight: .bottomTrailing
        case .bottom: .bottom
        case .bottomLeft: .bottomLeading
        case .left: .leading
        }
    }
}

private struct PlayerLayer: UIViewRepresentable {
    let player: AVPlayer

    final class View: UIView {
        override class var layerClass: AnyClass { AVPlayerLayer.self }
    }

    func makeUIView(context: Context) -> View {
        let view = View()
        (view.layer as? AVPlayerLayer)?.player = player
        return view
    }

    func updateUIView(_ view: View, context: Context) {}
}
