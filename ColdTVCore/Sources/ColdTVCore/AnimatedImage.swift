import Foundation
import ImageIO

/// A decoded emote. A still image has one frame.
public struct AnimatedImage: @unchecked Sendable {
    public let frames: [CGImage]
    public let duration: TimeInterval

    /// Decodes GIF, PNG and WebP, no larger than `maxPixels`.
    public init?(_ data: Data, maxPixels: Int, maxFrames: Int = 60) {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        let count = CGImageSourceGetCount(source)
        // Long animations skip frames, which keeps their speed and saves memory.
        let step = max(1, Int((Double(count) / Double(maxFrames)).rounded(.up)))
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceThumbnailMaxPixelSize: maxPixels,
            kCGImageSourceShouldCacheImmediately: true,
        ]
        frames = stride(from: 0, to: count, by: step).compactMap {
            CGImageSourceCreateThumbnailAtIndex(source, $0, options as CFDictionary)
        }
        guard !frames.isEmpty else { return nil }
        duration = (0..<count).reduce(0) { $0 + Self.delay(source, $1) }
    }

    private static func delay(_ source: CGImageSource, _ index: Int) -> TimeInterval {
        let properties = CGImageSourceCopyPropertiesAtIndex(source, index, nil) as? [CFString: Any] ?? [:]
        let keys: [(CFString, CFString)] = [
            (kCGImagePropertyWebPDictionary, kCGImagePropertyWebPUnclampedDelayTime),
            (kCGImagePropertyGIFDictionary, kCGImagePropertyGIFUnclampedDelayTime),
            (kCGImagePropertyPNGDictionary, kCGImagePropertyAPNGUnclampedDelayTime),
        ]
        for (dictionary, key) in keys {
            // Browsers slow down delays this short too; many GIFs rely on it.
            if let delay = (properties[dictionary] as? [CFString: Any])?[key] as? Double { return delay > 0.01 ? delay : 0.1 }
        }
        return 0.1
    }
}
