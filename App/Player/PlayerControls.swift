import ColdTVCore
import SwiftUI

struct PlayerControls: View {
    let stream: LiveStream
    @Bindable var model: PlayerModel
    let chat: ChatModel
    let options: ChatOptions
    @Binding var isShown: Bool
    @Binding var screen: Screen?

    private enum Control { case pause, quality, channel, chat, layout, message, position }
    private struct Activity: Equatable { let focus: Control?, clicks: Int }

    @FocusState private var focus: Control?
    @State private var draft = ""
    @State private var isEditingLayout = false
    @State private var clicks = 0

    var body: some View {
        Group { if isEditingLayout { layoutBar } else { playerBar } }
            .task(id: Activity(focus: focus, clicks: clicks)) {
                // Without a focus a menu or the keyboard is open.
                guard focus != nil else { return }
                try? await Task.sleep(for: .seconds(8))
                if !Task.isCancelled { isShown = false }
            }
    }

    /// Only a row of buttons, so that the chat stays visible while it changes. Moves out of the way of a chat at the
    /// bottom.
    private var layoutBar: some View {
        HStack(spacing: 24) {
            option(options.isOverVideo ? "Over video" : "Beside video", "rectangle.righthalf.inset.filled") {
                options.isOverVideo.toggle()
            }
            .focused($focus, equals: .position)
            if options.isOverVideo {
                option(options.position.name, "arrow.up.and.down.and.arrow.left.and.right") {
                    options.position = ChatPosition.allCases.next(after: options.position) ?? .right
                }
                option("Height \(options.height)%", "arrow.up.and.down") {
                    options.height = ChatLayout.heights.next(after: options.height) ?? 100
                }
                option("Background \(options.background)%", "circle.lefthalf.filled") {
                    options.background = ChatLayout.backgrounds.next(after: options.background) ?? 40
                }
            }
            option(options.isInSync ? "In sync" : "Not in sync", "clock") { options.isInSync.toggle() }
            option("Done", "checkmark") { isEditingLayout = false }
        }
        .font(.system(size: 24))
        .lineLimit(1).minimumScaleFactor(0.6)
        .padding(60)
        .frame(
            maxWidth: .infinity, maxHeight: .infinity,
            alignment: options.isOverVideo && options.position.isAtBottom ? .top : .bottom)
        .defaultFocus($focus, .position)
        .onAppear { focus = .position }
    }

    private func option(_ title: LocalizedStringKey, _ icon: String, action: @escaping () -> Void) -> some View {
        Button(title, systemImage: icon) {
            clicks += 1
            action()
        }
    }

    private var playerBar: some View {
        VStack(alignment: .leading, spacing: 30) {
            Spacer()
            VStack(alignment: .leading, spacing: 6) {
                Text(stream.channel.name).font(.title3.bold())
                Text(stream.title).lineLimit(2)
                Text(details).font(.caption).foregroundStyle(.secondary)
            }
            HStack(spacing: 30) {
                Button("Play or pause", systemImage: model.isPaused ? "play.fill" : "pause.fill") { model.togglePause() }
                    .labelStyle(.iconOnly)
                    .focused($focus, equals: .pause)
                Menu {
                    Picker("Quality", selection: $model.quality) {
                        Text("Best").tag(String?.none)
                        ForEach(model.qualities, id: \.self) { Text($0).tag(String?.some($0)) }
                    }
                    Toggle("Low latency", isOn: $model.isLowLatency)
                } label: {
                    Label(model.quality ?? String(localized: "Best"), systemImage: "slider.horizontal.3")
                }
                .focused($focus, equals: .quality)
                Button("Channel", systemImage: "person.crop.circle") { screen = .channel(stream.channel) }
                    .focused($focus, equals: .channel)
                Button(
                    options.isShown ? "Hide chat" : "Show chat",
                    systemImage: options.isShown ? "bubble.left.fill" : "bubble.left"
                ) { options.isShown.toggle() }
                .focused($focus, equals: .chat)
                Button("Chat layout", systemImage: "rectangle.inset.topright.filled") {
                    options.isShown = true
                    isEditingLayout = true
                }
                .labelStyle(.iconOnly)
                .focused($focus, equals: .layout)
                TextField("Send a message", text: $draft)
                    .focused($focus, equals: .message)
                    .onSubmit {
                        let text = draft
                        draft = ""
                        Task { await chat.send(text) }
                    }
                    .frame(maxWidth: 560)
            }
            .lineLimit(1).minimumScaleFactor(0.6)
            if let error = chat.sendError { Text(error).font(.caption).foregroundStyle(.orange) }
        }
        .padding(80)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background {
            LinearGradient(colors: [.clear, .black.opacity(0.9)], startPoint: .center, endPoint: .bottom)
        }
        .defaultFocus($focus, .pause)
        .onAppear { focus = .pause }
    }

    private var details: String {
        var parts = [stream.game]
        if let viewers = stream.viewers { parts.append(String(localized: "\(viewers.formatted()) viewers")) }
        if let start = stream.startedAt {
            let time = Duration.seconds(Date.now.timeIntervalSince(start))
            let text = time.formatted(.units(allowed: [.hours, .minutes], width: .narrow))
            parts.append(String(localized: "live for \(text)"))
        }
        return parts.filter { !$0.isEmpty }.joined(separator: " · ")
    }
}

extension ChatPosition {
    fileprivate var name: LocalizedStringKey {
        switch self {
        case .topLeft: "Top left"
        case .top: "Top"
        case .topRight: "Top right"
        case .right: "Right"
        case .bottomRight: "Bottom right"
        case .bottom: "Bottom"
        case .bottomLeft: "Bottom left"
        case .left: "Left"
        }
    }
}
