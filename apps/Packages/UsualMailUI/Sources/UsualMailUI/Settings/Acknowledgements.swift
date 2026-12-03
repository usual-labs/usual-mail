import Foundation
import UsualMailDesign
import UsualMailKit

/// The app's own licence and what the apps ship from others (`THIRD_PARTY_NOTICES.md` at the repository's root, for the
/// apps), for Settings' About tab. Each opens its full licence text, read from a bundle the app carries, so it reads
/// offline: this package's `Resources/Licences/` (copied as they are: `LICENSE`, GRDB.swift's from its checkout,
/// swift.org's `LICENSE.txt`, the Rails notice from GRDB's own file, the Unsplash License's words), or the design
/// package's, which already carries the fonts' and the icons' (`Bundle.usualMailDesign`). Not the server's npm
/// packages, which the apps don't ship, nor SF Symbols, which the system draws.
struct Acknowledgement: Identifiable, Hashable, Sendable {
    /// Which bundle holds the text.
    enum Bundled: Hashable, Sendable {
        /// This package's resources.
        case app
        /// The design package's, in its `Fonts` folder when `fonts`.
        case design(fonts: Bool)
    }

    let id: String
    /// What it is, as the list names it.
    let name: String
    /// Whose it is and what the apps use it for, as the text's own notice says, in one line.
    let about: String
    /// The licence's short name, at the row's right.
    let licence: String
    /// The text's file, with its extension.
    let file: String
    let bundled: Bundled
    /// A page about it on the web, with its link's words: the app's source code, the photo's page.
    var page: Page? = nil

    struct Page: Hashable, Sendable {
        let title: String
        let url: URL
    }

    /// The full licence text, or nil when its file isn't in the bundle.
    var text: String? {
        let name = (file as NSString).deletingPathExtension
        let kind = (file as NSString).pathExtension
        let url: URL?
        switch bundled {
        case .app:
            url = Bundle.module.url(forResource: name, withExtension: kind)
        case .design(let fonts):
            // Processed resources may land flat or in their folder.
            let design = Bundle.usualMailDesign
            url =
                (fonts ? design.url(forResource: name, withExtension: kind, subdirectory: "Fonts") : nil)
                ?? design.url(forResource: name, withExtension: kind)
        }
        guard let url, let text = try? String(contentsOf: url, encoding: .utf8) else { return nil }
        return text
    }

    /// The text in paragraphs, as written: split at blank lines only, every word and line break kept.
    var paragraphs: [String] {
        (text ?? "").components(separatedBy: "\n\n").map { $0.trimmingCharacters(in: .newlines) }
            .filter { !$0.isEmpty }
    }
}

enum Acknowledgements {
    /// Usual Mail's own licence.
    static let own = Acknowledgement(
        id: "usual-mail", name: "Usual Mail",
        about: "Free software: you may share and change it under this licence. It comes with no warranty.",
        licence: "AGPL-3.0-only",
        file: "AGPL-3.0.txt", bundled: .app, page: .init(title: "Source code", url: ProjectLinks.repository))

    /// The version of GRDB.swift the apps are built with (`Package.resolved`; a test keeps it so).
    static let grdbVersion = "7.12.0"

    /// What the apps ship from others, in the order the list shows it.
    static let others: [Acknowledgement] = [
        Acknowledgement(
            id: "grdb", name: "GRDB.swift \(grdbVersion)",
            about: "© 2015–2025 Gwendal Roué. Keeps the mail on this device.", licence: "MIT",
            file: "GRDB-LICENSE.txt", bundled: .app),
        Acknowledgement(
            id: "swift", name: "Parts of the Swift project, in GRDB.swift",
            about: "© 2014–2020 Apple Inc. and the Swift project authors.",
            licence: "Apache-2.0 with Runtime Library Exception", file: "Swift-LICENSE.txt", bundled: .app),
        Acknowledgement(
            id: "rails-inflections", name: "Rails' English inflections, in GRDB.swift",
            about: "© 2005–2019 David Heinemeier Hansson.", licence: "MIT", file: "Rails-Inflections-LICENSE.txt",
            bundled: .app),
        Acknowledgement(
            id: "geist", name: "Geist Sans and Geist Serif",
            about: "© 2023 Vercel, in collaboration with basement.studio. The app's type.", licence: "OFL-1.1",
            file: "Geist-OFL.txt", bundled: .design(fonts: true)),
        Acknowledgement(
            id: "prociono", name: "Prociono", about: "© 2011 Barry Schwartz. The wordmark's type.",
            licence: "OFL-1.1", file: "Prociono-OFL.txt", bundled: .design(fonts: true)),
        Acknowledgement(
            id: "hugeicons", name: "Hugeicons' free icons", about: "© 2025 Hugeicons. The app's icons.",
            licence: "MIT", file: "Hugeicons-LICENSE.md", bundled: .design(fonts: false)),
        Acknowledgement(
            id: "wallpaper", name: "The wallpaper",
            about: "A photograph of a tree on a green hill, from Unsplash. The background and the app's icon.",
            licence: "Unsplash License", file: "Unsplash-License.txt", bundled: .app,
            page: .init(title: "The photo on Unsplash", url: photoPage)),
    ]

    /// Every entry, the app's own first.
    static var all: [Acknowledgement] { [own] + others }

    /// The wallpaper's page on Unsplash, as `THIRD_PARTY_NOTICES.md` links it.
    static let photoPage = URL(
        string: "https://unsplash.com/photos/a-single-tree-stands-on-a-rolling-green-hill-UgzSrkLwcxE")!
}
