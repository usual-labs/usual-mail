import Foundation

/// The language a person speaks their answers in: a choice of this device's, by default what the device is set to.
public enum SpokenLanguage {
    /// Where the device keeps the choice, as a language tag; empty until they make one.
    public static let key = "speaking.language"

    /// What to listen to: the choice, else the first of the device's languages that is `offered`, else English.
    public static func pick(
        _ chosen: String, preferred: [String] = Locale.preferredLanguages, offered: [Locale]
    ) -> Locale? {
        let wanted = (chosen.isEmpty ? [] : [chosen]) + preferred + ["en-US"]
        return wanted.lazy.compactMap { match($0, in: offered) }.first ?? offered.first
    }

    /// Which of `offered` a language tag means: that very one, else the language as most of its speakers speak it, so
    /// English in Germany is that of the United States, else as it is spoken anywhere.
    static func match(_ tag: String, in offered: [Locale]) -> Locale? {
        let wanted = Locale.Language(identifier: tag)
        guard let code = wanted.languageCode else { return nil }
        let same = offered.filter { $0.language.languageCode == code }
        func spoken(in region: Locale.Region?) -> Locale? {
            region.flatMap { region in same.first { $0.region == region } }
        }
        // The country most of those who speak it are in.
        let most = Locale.Language(identifier: Locale.Language(identifier: code.identifier).maximalIdentifier).region
        return spoken(in: wanted.region) ?? spoken(in: most) ?? same.first
    }

    /// The device's own languages among `offered`, in the person's order: the ones they are likely to change between.
    public static func likely(
        _ preferred: [String] = Locale.preferredLanguages, offered: [Locale]
    ) -> [Locale] {
        preferred.compactMap { match($0, in: offered) }.reduce(into: []) { likely, language in
            if !likely.contains(language) { likely.append(language) }
        }
    }

    /// Whether words of this language stand apart.
    static func spacesWords(_ language: Locale) -> Bool {
        !["ja", "zh", "yue", "th"].contains(language.language.languageCode?.identifier)
    }
}

extension Locale {
    /// Its tag, as the device keeps it: "en-US".
    public var tag: String { identifier(.bcp47) }
}
