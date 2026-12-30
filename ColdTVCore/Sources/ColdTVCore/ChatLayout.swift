import Foundation

/// Where the chat sits on top of the video, in the order a button goes through them: clockwise.
public enum ChatPosition: String, CaseIterable, Sendable {
    case topLeft = "Top left"
    case top = "Top"
    case topRight = "Top right"
    case right = "Right"
    case bottomRight = "Bottom right"
    case bottom = "Bottom"
    case bottomLeft = "Bottom left"
    case left = "Left"

    public var isAtBottom: Bool { [.bottomLeft, .bottom, .bottomRight].contains(self) }
}

/// The steps of the chat's settings, in percent.
public enum ChatLayout {
    /// Of the screen's height.
    public static let heights = [25, 33, 50, 66, 75, 100]
    /// How solid the background is; 0 is none at all.
    public static let backgrounds = [0, 20, 40, 60, 80, 100]
}

extension Collection where Element: Equatable {
    /// The element after `current`, starting over after the last one.
    public func next(after current: Element) -> Element? {
        guard let index = firstIndex(of: current) else { return first }
        let next = self.index(after: index)
        return next == endIndex ? first : self[next]
    }
}
