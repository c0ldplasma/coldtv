import AVFoundation
import ColdTVCore
import Foundation

/// Plays one channel, and starts over by itself when playback breaks.
@Observable
final class PlayerModel {
    enum State: Equatable {
        case loading
        case playing
        case failed(String)
    }

    let player = AVPlayer()
    let login: String
    private(set) var state = State.loading
    private(set) var status: PlaybackStatus?
    private(set) var qualities: [String] = []
    private(set) var isPaused = false
    /// How far the picture is behind the streamer, for the chat to wait as long.
    private(set) var latency: TimeInterval = 0
    /// The quality to play, nil for the best one. Changing it starts over.
    var quality = UserDefaults.standard.string(forKey: "quality") {
        didSet { UserDefaults.standard.set(quality, forKey: "quality") }
    }

    /// Whether to be as close to live as possible. Changing it starts over.
    var isLowLatency = UserDefaults.standard.object(forKey: "lowLatency") as? Bool ?? true {
        didSet { UserDefaults.standard.set(isLowLatency, forKey: "lowLatency") }
    }

    private var loader: PlaylistLoader?

    init(login: String) {
        self.login = login
        player.appliesMediaSelectionCriteriaAutomatically = false
    }

    /// Plays until the task is cancelled.
    func run() async {
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback)
        try? AVAudioSession.sharedInstance().setActive(true)
        while !Task.isCancelled {
            var pause = 2.0
            do {
                state = .loading
                try await play()
            } catch let error as StreamError {
                state = .failed(error.text)
                // The streamer may come back.
                pause = 15
            } catch where !Task.isCancelled {
                state = .failed(error.text)
            } catch {}
            player.replaceCurrentItem(with: nil)
            try? await Task.sleep(for: .seconds(pause))
        }
        player.replaceCurrentItem(with: nil)
        loader = nil
    }

    func togglePause() {
        isPaused.toggle()
        if isPaused {
            player.pause()
        } else {
            // The playlist only reaches back half a minute, so go on live.
            player.seek(to: .positiveInfinity)
            player.play()
        }
    }

    private func play() async throws {
        let sessions = await streamSessions.sessions(login)
        let source = LiveStreamSource(sessions: sessions, quality: quality, isLowLatency: isLowLatency) { [weak self] status in
            Task { @MainActor in self?.status = status }
        }
        qualities = try await source.qualities()
        try await source.waitUntilReady()

        let loader = PlaylistLoader(source: source) { _ in }
        self.loader = loader
        let item = AVPlayerItem(asset: loader.makeAsset())
        // Catches up after a stall, instead of staying further behind.
        item.automaticallyPreservesTimeOffsetFromLive = true
        player.replaceCurrentItem(with: item)
        isPaused = false
        player.play()

        // Tells the store that the channel is still being watched.
        let keepsSessions = Task { [login] in
            while !Task.isCancelled {
                _ = await streamSessions.sessions(login)
                try await Task.sleep(for: .seconds(60))
            }
        }
        defer { keepsSessions.cancel() }

        var lastTime = CMTime.invalid
        var lastProgress = Date.now
        while true {
            try await Task.sleep(for: .seconds(1))
            if let error = item.error { throw error }
            if item.currentTime() != lastTime {
                if lastTime.isValid { state = .playing }
                lastTime = item.currentTime()
                lastProgress = .now
                if let date = item.currentDate() { latency = min(max(Date.now.timeIntervalSince(date), 0), 60) }
            }
            if isPaused || status == .waitingForAd { lastProgress = .now }
            // Nothing for a while: the stream has ended, or the player is stuck. Loading it again tells which.
            if Date.now.timeIntervalSince(lastProgress) > 12 { return }
        }
    }
}
