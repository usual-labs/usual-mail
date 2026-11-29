import Testing

@testable import UsualMailUI

/// The iPhone switcher's menu draws its icons as templates, from alpha alone; a pixel's darkness becomes its alpha first
/// (`Icon.menuTemplateAlpha`), so the person icon's grey fill goes and its stroke stays, an outline like the others'
/// (the screenshot pass of 2026-11-28: it drew solid black).
struct MenuIconTests {
    @Test func theStrokeStaysAndTheGreyFillGoes() {
        // The icons' stroke, #141B34.
        #expect(Icon.menuTemplateAlpha(red: 0x14, green: 0x1B, blue: 0x34, alpha: 255) >= 250)
        // The person's fill, #D9D9D9: gone.
        #expect(Icon.menuTemplateAlpha(red: 0xD9, green: 0xD9, blue: 0xD9, alpha: 255) == 0)
        // An edge half covered by the stroke keeps about half.
        let edge = Icon.menuTemplateAlpha(red: 0x14, green: 0x1B, blue: 0x34, alpha: 128)
        #expect(edge > 120 && edge < 135)
        // Nothing stays nothing.
        #expect(Icon.menuTemplateAlpha(red: 0, green: 0, blue: 0, alpha: 0) == 0)
    }
}
