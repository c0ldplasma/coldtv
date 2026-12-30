import AVKit
import ColdTVCore
import SwiftUI

/// Plays a past broadcast with the system's player, going on where it was left.
struct VideoView: View {
    let video: Video
    let fromStart: Bool

    @Environment(\.scenePhase) private var scenePhase
    @State private var player = AVPlayer()
    @State private var error: String?

    var body: some View {
        ZStack {
            Color.black
            if let error { Text(error) } else { SystemPlayer(player: player, duration: video.duration) }
        }
        .ignoresSafeArea()
        .task {
            do {
                try await play()
            } catch where !Task.isCancelled {
                self.error = error.text
            } catch {}
        }
        .onChange(of: scenePhase) { save() }
        .onDisappear {
            save()
            player.replaceCurrentItem(with: nil)
        }
    }

    private func play() async throws {
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback)
        try? AVAudioSession.sharedInstance().setActive(true)
        let item = AVPlayerItem(url: try await VideoSource.url(videoID: video.id))
        let title = AVMutableMetadataItem()
        title.identifier = .commonIdentifierTitle
        title.value = video.title as NSString
        title.extendedLanguageTag = "und"
        item.externalMetadata = [title]
        player.replaceCurrentItem(with: item)
        while item.status != .readyToPlay {
            if let error = item.error { throw error }
            try await Task.sleep(for: .milliseconds(100))
        }
        // Always seek: the recording of a running stream would start at its end otherwise.
        let start = fromStart ? 0 : VideoProgress.load().resumePosition(video.id) ?? 0
        await player.seek(
            to: CMTime(seconds: start, preferredTimescale: 600),
            toleranceBefore: CMTime(seconds: 2, preferredTimescale: 600), toleranceAfter: .zero)
        player.play()
        while true {
            // Often enough for when the app gets killed.
            try await Task.sleep(for: .seconds(10))
            if let error = item.error { throw error }
            save()
        }
    }

    private func save() {
        guard let item = player.currentItem, item.status == .readyToPlay, item.currentTime().seconds > 5 else { return }
        // The recording of a running stream has no end yet.
        let duration = item.duration.isNumeric ? item.duration.seconds : max(video.duration, item.currentTime().seconds)
        var progress = VideoProgress.load()
        progress.save(video.id, position: item.currentTime().seconds, duration: duration, now: .now)
        VideoProgress.save(progress)
    }
}

enum VideoProgress {
    static func load() -> WatchProgress {
        UserDefaults.standard.data(forKey: "watchProgress")
            .flatMap { try? JSONDecoder().decode(WatchProgress.self, from: $0) } ?? WatchProgress()
    }

    static func save(_ progress: WatchProgress) {
        UserDefaults.standard.set(try? JSONEncoder().encode(progress), forKey: "watchProgress")
    }
}

private struct SystemPlayer: UIViewControllerRepresentable {
    let player: AVPlayer
    let duration: TimeInterval

    func makeUIViewController(context: Context) -> AVPlayerViewController {
        let controller = AVPlayerViewController()
        controller.player = player
        controller.transportBarCustomMenuItems = [jumpMenu]
        return controller
    }

    /// Times all over the broadcast, because fast forward is far too slow for one of several hours.
    private var jumpMenu: UIMenu {
        // The smallest steps that still make a short list.
        let step = [5.0, 10, 15, 30].map { $0 * 60 }.first { duration / $0 <= 25 } ?? 3600
        let times = stride(from: 0, to: duration, by: step).map { time in
            UIAction(title: Duration.seconds(time).formatted(.time(pattern: .hourMinuteSecond))) { [player] _ in
                player.seek(to: CMTime(seconds: time, preferredTimescale: 600))
            }
        }
        return UIMenu(
            title: String(localized: "Jump to"), image: UIImage(systemName: "clock.arrow.circlepath"),
            children: times)
    }

    func updateUIViewController(_ controller: AVPlayerViewController, context: Context) {}
}
