import AppKit
import SwiftUI
import Testing
import UsualMailKit

@testable import UsualMailUI

/// The mail page's details on the Mac, laid out in a window and clicked through AppKit's own hit-testing: with the
/// details' words selectable there (the review of 2026-12-05), a click on "and N more" still lands and opens the rest.
/// On the iPhone the same selection took the button's taps (known-issues.md), so the words aren't selectable there.
@MainActor
struct MessageDetailsHostedTests {
    /// Where "and N more" is, as SwiftUI lays it out.
    private final class Seen {
        var more: CGRect?
    }

    @Test func aClickOnAndNMoreLandsBesideSelectableWords() async throws {
        #expect(Theme.registerFonts().isEmpty)
        let data = SampleData.tour.manyRecipients
        let store = try await MailStore.sample(data)
        let message = try #require(data.messages.first { $0.threadId == "thr_16" })
        let seen = Seen()
        let root = MessageDetails(message: message, inbox: data.inboxes.first { $0.id == message.inboxId })
            .environment(store)
            .frame(width: 500, alignment: .topLeading)
            .padding(20)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .overlayPreferenceValue(LayoutMarks.self) { marks in
                GeometryReader { proxy in
                    let frame = marks[.detailsMore].map { proxy[$0] }
                    Color.clear
                        .onAppear { seen.more = frame }
                        .onChange(of: frame) { _, now in seen.more = now }
                }
            }
        let host = NSHostingView(rootView: root)
        let window = NSWindow(
            contentRect: NSRect(x: -4_000, y: -4_000, width: 600, height: 500), styleMask: [.titled],
            backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.contentView = host
        // Key, as a window clicked in is: a button in a window that isn't takes no first click. Far off any screen.
        window.makeKeyAndOrderFront(nil)
        defer { window.close() }
        try await waitFor {
            host.layoutSubtreeIfNeeded()
            return seen.more != nil
        }
        let frame = try #require(seen.more)
        // From SwiftUI's space in the hosting view to the window's, as AppKit hit-tests a click.
        let point = host.convert(NSPoint(x: frame.midX, y: frame.midY), to: nil)
        for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
            let event = try #require(
                NSEvent.mouseEvent(
                    with: type, location: point, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                    windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1))
            window.sendEvent(event)
        }
        // Opened: the button gives way to the last two people.
        try await waitFor(seconds: 3) {
            host.layoutSubtreeIfNeeded()
            return seen.more == nil
        }
        #expect(seen.more == nil)
    }
}
