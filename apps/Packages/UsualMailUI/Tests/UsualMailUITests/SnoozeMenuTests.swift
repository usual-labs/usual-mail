import AppKit
import SwiftUI
import Testing

@testable import UsualMailUI

/// The Mac's snooze menu fits its longest choice (the screenshot pass of 2026-11-28: at a fixed 260 points "Tomorrow,
/// if nobody has answered" lost its end), laid out in the app's own fonts.
@MainActor
struct SnoozeMenuTests {
    @Test func theMenuIsAsWideAsItsLongestChoiceNeeds() {
        _ = Theme.registerFonts()
        let now = Date()
        let rows = SnoozeChoice.choices(now: now).map { choice in
            NSHostingView(rootView: MenuRow(icon: .snoozed, title: choice.title) {}.fixedSize()).fittingSize.width
        }
        let longest = try? #require(rows.max())
        let menu = NSHostingView(rootView: SnoozeMenu { _ in }).fittingSize.width
        // The rows and the menu's 6-point margin either side.
        #expect(menu >= (longest ?? 0) + 12)
        #expect(menu >= SnoozeMenu.minWidth)
        #expect(SnoozeChoice.choices(now: now).contains { $0.title == "Tomorrow, if nobody has answered" })
    }
}
