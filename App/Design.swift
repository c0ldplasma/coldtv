// From Spec/design.json, by scripts/check-contract.py --write.

import CoreGraphics

enum Design {
    static let accent: UInt32 = 0x7CD0FF
    static let onAccent: UInt32 = 0x00344A
    static let surface: UInt32 = 0x121318
    static let raised: UInt32 = 0x1F1F25
    static let cornerRadius: CGFloat = 28
    static let chatWidth: CGFloat = 460
    static let chatText: CGFloat = 23
    static let chatEmote: CGFloat = 34
    static let chatBadge: CGFloat = 22
    static let columnSpacing: CGFloat = 48
    static let streamColumns = 4
    static let categoryColumns = 6
    static let offlineColumns = 7
    static let avatar: CGFloat = 160
    static let profileAvatar: CGFloat = 220
}
