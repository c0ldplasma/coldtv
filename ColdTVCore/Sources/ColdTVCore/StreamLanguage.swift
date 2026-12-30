import Foundation

/// The languages of the filter, by the codes Twitch uses.
public enum StreamLanguage {
    public static let codes = [
        "de", "en", "ar", "cs", "da", "el", "es", "fi", "fr", "hu", "it", "ja", "ko", "nl", "no", "pl", "pt", "ro", "ru",
        "sv", "th", "tr", "uk", "vi", "zh",
    ]

    public static func name(_ code: String) -> String {
        Locale.current.localizedString(forLanguageCode: code) ?? code
    }

    /// The selection as one text, for the settings. Empty for all languages.
    public static func selection(_ text: String) -> Set<String> { Set(text.split(separator: ",").map(String.init)) }
    public static func text(_ selection: Set<String>) -> String { selection.sorted().joined(separator: ",") }
}

extension [LiveStream] {
    /// Only streams in one of `languages`, or all when there is none.
    public func inLanguages(_ languages: Set<String>) -> [LiveStream] {
        languages.isEmpty ? self : filter { languages.contains($0.language) }
    }
}
