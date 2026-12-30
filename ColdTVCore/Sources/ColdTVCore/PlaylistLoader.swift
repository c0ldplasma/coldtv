import AVFoundation

/// Hands AVPlayer the playlists of a `LiveStreamSource`. The video segments are loaded by AVPlayer itself.
public final class PlaylistLoader: NSObject, AVAssetResourceLoaderDelegate, Sendable {
    private let source: LiveStreamSource
    private let onError: @Sendable (Error) -> Void

    public init(source: LiveStreamSource, onError: @escaping @Sendable (Error) -> Void) {
        self.source = source
        self.onError = onError
    }

    /// The asset holds its delegate weakly, so keep the loader for as long as it plays.
    public func makeAsset() -> AVURLAsset {
        // AVPlayer only asks the delegate about schemes it can't load itself.
        let asset = AVURLAsset(url: URL(string: "coldtv://\(source.login)/live.m3u8")!)
        asset.resourceLoader.setDelegate(self, queue: DispatchQueue(label: "coldtv.playlist"))
        return asset
    }

    public func resourceLoader(
        _ resourceLoader: AVAssetResourceLoader,
        shouldWaitForLoadingOfRequestedResource request: AVAssetResourceLoadingRequest
    ) -> Bool {
        Task {
            do {
                let data = Data(try await source.playlist().utf8)
                guard !request.isCancelled else { return }
                request.contentInformationRequest?.contentType = "public.m3u-playlist"
                request.contentInformationRequest?.contentLength = Int64(data.count)
                request.contentInformationRequest?.isByteRangeAccessSupported = false
                request.dataRequest?.respond(with: data)
                request.finishLoading()
            } catch {
                guard !request.isCancelled else { return }
                request.finishLoading(with: error)
                onError(error)
            }
        }
        return true
    }
}
