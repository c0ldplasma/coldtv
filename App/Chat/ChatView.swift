import ColdTVCore
import SwiftUI

/// The newest messages, from the bottom up. It doesn't scroll, so the remote never gets stuck in it.
struct ChatView: View {
    let chat: ChatModel
    /// Keeps the text readable on the bare video.
    var hasTextShadow = false

    var body: some View {
        // Takes the offered size, and lets old messages stick out at the top.
        Color.clear
            .overlay(alignment: .bottom) {
                VStack(alignment: .leading, spacing: 12) {
                    ForEach(chat.messages.suffix(40)) { MessageView(message: $0, hasTextShadow: hasTextShadow).equatable() }
                }
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 20).padding(.bottom, 30)
            }
            .clipped()
            .overlay(alignment: .top) {
                if !chat.isConnected {
                    Text("Connecting to chat…").font(.system(size: 20)).foregroundStyle(.secondary).padding(30)
                }
            }
            .accessibilityHidden(true)
    }
}

private struct MessageView: View, Equatable {
    let message: ChatMessage
    let hasTextShadow: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            if let notice = message.notice { Text(notice).foregroundStyle(.accent) }
            if let name = message.replyTo {
                Label(name, systemImage: "arrowshape.turn.up.left.fill").font(.system(size: 17)).foregroundStyle(.secondary)
            }
            if message.notice == nil || !message.tokens.isEmpty {
                FlowLayout(spacing: 6, lineSpacing: 3) {
                    ForEach(Array(message.badges.enumerated()), id: \.offset) { EmoteImage(url: $1, height: Design.chatBadge) }
                    Text(message.author + (message.isAction ? "" : ":")).bold().foregroundStyle(authorColor)
                        .shadow(color: shadow, radius: 2)
                    ForEach(Array(message.tokens.enumerated()), id: \.offset) { token($1) }
                }
            }
        }
        .font(.system(size: Design.chatText))
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(message.notice == nil ? 0 : 12)
        .background(message.notice == nil ? .clear : .white.opacity(0.1), in: .rect(cornerRadius: 18))
    }

    @ViewBuilder private func token(_ token: ChatToken) -> some View {
        switch token {
        case .text(let text): Text(text).foregroundStyle(message.isAction ? authorColor : .white).shadow(color: shadow, radius: 2)
        case .mention(let text):
            Text(text).bold().padding(.horizontal, 6).foregroundStyle(.onAccent).background(.accent, in: .capsule)
        case .emote(let stack):
            ZStack { ForEach(Array(stack.enumerated()), id: \.offset) { EmoteImage(url: $1.url, height: Design.chatEmote) } }
        }
    }

    private var shadow: Color { hasTextShadow ? .black : .clear }

    private var authorColor: Color {
        Color(rgb: message.color)
    }
}

/// Places words and emotes next to each other, like text.
private struct FlowLayout: Layout {
    let spacing: CGFloat
    let lineSpacing: CGFloat

    func makeCache(subviews: Subviews) -> (width: CGFloat, frames: [CGRect], size: CGSize) { (-1, [], .zero) }

    func updateCache(_ cache: inout (width: CGFloat, frames: [CGRect], size: CGSize), subviews: Subviews) {
        cache.width = -1
    }

    func sizeThatFits(
        proposal: ProposedViewSize, subviews: Subviews, cache: inout (width: CGFloat, frames: [CGRect], size: CGSize)
    ) -> CGSize {
        arrange(width: proposal.width ?? .infinity, subviews, &cache)
        return cache.size
    }

    func placeSubviews(
        in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews,
        cache: inout (width: CGFloat, frames: [CGRect], size: CGSize)
    ) {
        arrange(width: bounds.width, subviews, &cache)
        for (subview, frame) in zip(subviews, cache.frames) {
            subview.place(
                at: CGPoint(x: bounds.minX + frame.minX, y: bounds.minY + frame.minY), proposal: ProposedViewSize(frame.size))
        }
    }

    private func arrange(
        width: CGFloat, _ subviews: Subviews, _ cache: inout (width: CGFloat, frames: [CGRect], size: CGSize)
    ) {
        guard cache.width != width else { return }
        var frames: [CGRect] = []
        var line = 0
        var x: CGFloat = 0
        var y: CGFloat = 0
        var height: CGFloat = 0
        func endLine() {
            for index in line..<frames.count { frames[index].origin.y = y + (height - frames[index].height) / 2 }
            line = frames.count
        }
        for subview in subviews {
            let size = subview.sizeThatFits(ProposedViewSize(width: width, height: nil))
            if x > 0, x + size.width > width {
                endLine()
                y += height + lineSpacing
                x = 0
                height = 0
            }
            frames.append(CGRect(origin: CGPoint(x: x, y: y), size: size))
            x += size.width + spacing
            height = max(height, size.height)
        }
        endLine()
        cache = (width, frames, CGSize(width: width.isFinite ? width : x, height: y + height))
    }
}
