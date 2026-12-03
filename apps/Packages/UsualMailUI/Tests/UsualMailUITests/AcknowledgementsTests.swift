import Foundation
import Testing
import UsualMailDesign
import UsualMailKit

@testable import UsualMailUI

/// Settings' About tab's licences (`Acknowledgements`): every entry's full text loads from the app's bundles, offline;
/// the copies are the originals; and the list names what the apps ship from others, and nothing they don't.
struct AcknowledgementsTests {
    /// The repository's root, found from this file: apps/Packages/UsualMailUI/Tests/UsualMailUITests/.
    static let root = URL(filePath: #filePath)
        .deletingLastPathComponent()  // UsualMailUITests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // UsualMailUI
        .deletingLastPathComponent()  // Packages
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // usual-mail

    /// GRDB.swift's checkout, as this package resolved it for these tests.
    static let grdbCheckout = root.appending(path: "apps/Packages/UsualMailUI/.build/checkouts/GRDB.swift")

    @Test func everyTextLoadsFromTheBundle() throws {
        let starts: [String: String] = [
            "usual-mail": "GNU AFFERO GENERAL PUBLIC LICENSE", "grdb": "Copyright (C) 2015-2025 Gwendal Roué",
            "swift": "Apache License", "rails-inflections": "Copyright (c) 2005-2019 David Heinemeier Hansson",
            "geist": "Copyright (c) 2023 Vercel, in collaboration with basement.studio",
            "prociono": "Copyright (c) 2011, Barry Schwartz", "hugeicons": "MIT License",
            "wallpaper": "Unsplash grants you an irrevocable, nonexclusive, worldwide copyright license",
        ]
        for entry in Acknowledgements.all {
            let text = try #require(entry.text, "\(entry.id): \(entry.file) isn't in the bundle")
            let start = try #require(starts[entry.id], "\(entry.id) has no expected start")
            #expect(text.trimmingCharacters(in: .whitespacesAndNewlines).hasPrefix(start), "\(entry.id)")
            #expect(entry.paragraphs.count > 0)
        }
        // The Swift project's licence carries its exception; the photo's, its limit.
        #expect(
            try #require(Acknowledgements.others.first { $0.id == "swift" }?.text).contains("Runtime Library Exception")
        )
        #expect(
            try #require(Acknowledgements.others.first { $0.id == "wallpaper" }?.text)
                .contains("compile images from Unsplash to replicate a similar or competing service"))
    }

    @Test func theAppsOwnLicenceIsTheRepositorysByteForByte() throws {
        let original = try Data(contentsOf: Self.root.appending(path: "LICENSE"))
        let bundled = try Data(
            contentsOf: try #require(Bundle.module.url(forResource: "AGPL-3.0", withExtension: "txt")))
        #expect(
            bundled == original, "Resources/Licences/AGPL-3.0.txt differs from the repository's LICENSE: copy it again."
        )
        #expect(Acknowledgements.own.licence == "AGPL-3.0-only")
        #expect(Acknowledgements.own.page?.url == ProjectLinks.repository)
        #expect(AboutWords.licence.contains("GNU Affero General Public License, version 3 only"))
        #expect(AboutWords.licence.contains("no warranty"))
    }

    @Test func grdbIsTheVersionEveryResolutionPinsWithItsOwnNotices() throws {
        // Every package the apps resolve has an entry; today GRDB.swift alone, pinned the same in all three files.
        let resolutions = [
            "apps/Packages/UsualMailKit/Package.resolved", "apps/Packages/UsualMailUI/Package.resolved",
            "apps/UsualMail.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved",
        ]
        for path in resolutions {
            let data = try Data(contentsOf: Self.root.appending(path: path))
            let resolved = try JSONDecoder().decode(Resolved.self, from: data)
            #expect(resolved.pins.map(\.identity) == ["grdb.swift"], "\(path)")
            #expect(resolved.pins.first?.state.version == Acknowledgements.grdbVersion, "\(path)")
        }
        let grdb = try #require(Acknowledgements.others.first { $0.id == "grdb" })
        #expect(grdb.name.hasSuffix(Acknowledgements.grdbVersion))
        // The copy is the checkout's licence; the notices of the parts from others are in its sources as bundled.
        let license = try String(contentsOf: Self.grdbCheckout.appending(path: "LICENSE"), encoding: .utf8)
        #expect(grdb.text == license)
        let inflections = try String(
            contentsOf: Self.grdbCheckout.appending(path: "GRDB/Utils/Inflections+English.swift"), encoding: .utf8)
        let rails = try #require(Acknowledgements.others.first { $0.id == "rails-inflections" }?.text)
        for line in rails.split(separator: "\n", omittingEmptySubsequences: true) {
            #expect(inflections.contains("// \(line)"), "\(line)")
        }
        let cursor = try String(
            contentsOf: Self.grdbCheckout.appending(path: "GRDB/Core/Cursor.swift"), encoding: .utf8)
        #expect(cursor.contains("Licensed under Apache License v2.0 with Runtime Library Exception"))
    }

    @Test func everyFontTheAppsCarryIsListed() {
        for face in UsualFonts.faces {
            let entry = face.family == .wordmark ? "prociono" : "geist"
            #expect(
                Acknowledgements.others.contains { $0.id == entry }, "\(face.file) has no entry")
            #expect(face.file.hasPrefix(entry == "prociono" ? "Prociono" : "Geist"), "\(face.file)")
        }
    }

    @Test func theIconsAndTheWallpaperAreListed() {
        // The apps' own icons and the design package's are Hugeicons' free set; the wallpaper is the photo.
        #expect(Icon.bundle.image(forResource: "wallpaper") != nil)
        #expect(Acknowledgements.others.contains { $0.id == "hugeicons" && $0.licence == "MIT" })
        #expect(
            Acknowledgements.others.contains {
                $0.id == "wallpaper" && $0.page?.url == Acknowledgements.photoPage && $0.licence == "Unsplash License"
            })
    }

    @Test func theListIsWhatTheAppsShipAndNothingElse() {
        // Not the server's npm packages, which the apps don't carry, nor SF Symbols, which the system draws.
        #expect(
            Acknowledgements.all.map(\.id)
                == ["usual-mail", "grdb", "swift", "rails-inflections", "geist", "prociono", "hugeicons", "wallpaper"])
        #expect(Set(Acknowledgements.all.map(\.file)).count == Acknowledgements.all.count)
    }

    /// The part of `Package.resolved` read here.
    private struct Resolved: Decodable {
        struct Pin: Decodable {
            struct State: Decodable { let version: String? }
            let identity: String
            let state: State
        }
        let pins: [Pin]
    }
}
