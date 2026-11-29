import AppKit
import SwiftUI
import Testing

@testable import UsualMailUI

/// The Feed's lines between posts stay visible on the whole card (the screenshot pass of 2026-11-29: the opaque
/// hairline, #E5E5EA, all but vanished where the iPhone card's frosted ground ran darker, about 236 of 255).
struct CardRuleTests {
    /// The grey `colour` makes over a ground of `ground` (0–255), and how far it is from that ground.
    private func contrast(_ colour: Color, over ground: Double) throws -> Double {
        let rgb = try #require(NSColor(colour).usingColorSpace(.sRGB))
        let line =
            Double(rgb.redComponent) * 255 * Double(rgb.alphaComponent)
            + ground * (1 - Double(rgb.alphaComponent))
        return abs(ground - line)
    }

    @Test func theRuleStaysVisibleOnLightAndDarkerGround() throws {
        // On white, about as light as the old hairline.
        #expect(try contrast(Theme.cardRule, over: 255) >= 20)
        // On the card's darker ground, still as far from it.
        #expect(try contrast(Theme.cardRule, over: 236) >= 18)
        // The old one there: under 10.
        #expect(try contrast(Theme.hairline, over: 236) < 10)
    }
}
