import SwiftUI

// ColdChat's dark colors: Indigo backgrounds and the Ice accent. The values are in Spec/design.json.
extension ShapeStyle where Self == Color {
    static var accent: Color { Color(rgb: Design.accent) }
    static var onAccent: Color { Color(rgb: Design.onAccent) }
    static var surface: Color { Color(rgb: Design.surface) }
    /// For what sits on the surface.
    static var raised: Color { Color(rgb: Design.raised) }
}

extension Color {
    init(rgb: UInt32) {
        let channel = { (shift: UInt32) in Double(rgb >> shift & 0xFF) / 255 }
        self.init(red: channel(16), green: channel(8), blue: channel(0))
    }
}

extension CGFloat {
    static let cornerRadius = Design.cornerRadius
}

/// Like the system's card style, with ColdChat's rounder corners.
struct CardStyle: ButtonStyle {
    var cornerRadius = CGFloat.cornerRadius

    func makeBody(configuration: Configuration) -> some View {
        Card(configuration: configuration, cornerRadius: cornerRadius)
    }

    struct Card: View {
        let configuration: Configuration
        let cornerRadius: CGFloat
        @Environment(\.isFocused) private var isFocused

        var body: some View {
            configuration.label
                .clipShape(.rect(cornerRadius: cornerRadius))
                .overlay { RoundedRectangle(cornerRadius: cornerRadius).strokeBorder(.accent, lineWidth: isFocused ? 5 : 0) }
                .shadow(color: .black.opacity(isFocused ? 0.6 : 0), radius: 24, y: 14)
                .scaleEffect(isFocused ? (configuration.isPressed ? 1.03 : 1.09) : 1)
                .animation(.easeOut(duration: 0.18), value: isFocused)
                .animation(.easeOut(duration: 0.1), value: configuration.isPressed)
        }
    }
}
