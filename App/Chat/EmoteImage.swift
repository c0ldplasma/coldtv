import ColdTVCore
import SwiftUI

/// An emote or badge of a fixed height. Animated ones play.
struct EmoteImage: View {
    let url: URL
    let height: CGFloat

    @State private var image: UIImage?

    var body: some View {
        Group {
            if let image = image ?? EmoteStore.shared.cached(url) {
                AnimatedImageView(image: image)
                    .frame(width: min(height * image.size.width / max(image.size.height, 1), height * 4), height: height)
            } else {
                Color.clear.frame(width: height, height: height)
            }
        }
        .task(id: url) { image = await EmoteStore.shared.image(url) }
    }
}

private struct AnimatedImageView: UIViewRepresentable {
    let image: UIImage

    func makeUIView(context: Context) -> UIImageView {
        let view = UIImageView()
        view.contentMode = .scaleAspectFit
        return view
    }

    func updateUIView(_ view: UIImageView, context: Context) {
        if view.image !== image { view.image = image }
    }

    func sizeThatFits(_ proposal: ProposedViewSize, uiView: UIImageView, context: Context) -> CGSize? {
        proposal.replacingUnspecifiedDimensions()
    }
}

final class EmoteStore {
    static let shared = EmoteStore()

    private let cache = NSCache<NSURL, UIImage>()
    private var loading: [URL: Task<UIImage?, Never>] = [:]

    init() {
        cache.totalCostLimit = 150_000_000
    }

    func cached(_ url: URL) -> UIImage? { cache.object(forKey: url as NSURL) }

    func image(_ url: URL) async -> UIImage? {
        if let image = cached(url) { return image }
        if let task = loading[url] { return await task.value }
        let task = Task { await Self.load(url) }
        loading[url] = task
        let image = await task.value
        loading[url] = nil
        if let image {
            let frames = CGFloat(image.images?.count ?? 1)
            cache.setObject(image, forKey: url as NSURL, cost: Int(image.size.width * image.size.height * 4 * frames))
        }
        return image
    }

    @concurrent private static func load(_ url: URL) async -> UIImage? {
        guard let (data, _) = try? await URLSession.shared.data(from: url),
            let decoded = AnimatedImage(data, maxPixels: 128)
        else { return nil }
        let frames = decoded.frames.map { UIImage(cgImage: $0) }
        return frames.count > 1 ? UIImage.animatedImage(with: frames, duration: decoded.duration) : frames[0]
    }
}
