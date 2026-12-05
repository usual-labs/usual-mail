import Foundation
import SwiftUI
import Testing
import UsualMailKit
import WebKit

@testable import UsualMailUI

#if os(macOS)
    import AppKit

    /// The Mac's trackpad swipes where AppKit and WebKit are in it, in offscreen windows: the question a swipe asks and
    /// its keys, a row that leaves the window mid-swipe, a shield, and a mail that keeps its sideways scroll, measured
    /// by WebKit itself (the re-check of 2026-12-01). One at a time: the swipes are the app's one watch
    /// (`TrackpadSwipes.shared`).
    @MainActor
    @Suite(.serialized)
    struct TrackpadHostedTests {
        private func window(_ view: NSView, titled: Bool = false) -> NSWindow {
            let frame = CGRect(x: -4_000, y: -4_000, width: 400, height: 600)
            let window = NSWindow(
                contentRect: frame, styleMask: titled ? [.titled] : [.borderless], backing: .buffered, defer: false)
            window.isReleasedWhenClosed = false
            view.frame = CGRect(origin: .zero, size: frame.size)
            window.contentView = view
            return window
        }

        private func waitFor(_ seconds: Double = 5, _ done: () -> Bool) async throws {
            let deadline = Date().addingTimeInterval(seconds)
            while !done(), Date() < deadline { try await Task.sleep(for: .milliseconds(20)) }
        }

        private func buttons(in view: NSView) -> [NSButton] {
            (view as? NSButton).map { [$0] } ?? view.subviews.flatMap { buttons(in: $0) }
        }

        // MARK: The question

        /// Shows the alert on the screen for about a second: a titled window and its sheet can't be kept offscreen
        /// (AppKit moves them on, known-issues.md), so it runs only with `USUAL_MAIL_ONSCREEN_TESTS=1` (apps-tests.md;
        /// the final check of 2026-12-01 saw it on the owner's screen in every run).
        @Test(.enabled(if: ProcessInfo.processInfo.environment["USUAL_MAIL_ONSCREEN_TESTS"] == "1"))
        func escapeCancelsTheQuestionAndReturnPressesNothing() async throws {
            // The re-check of 2026-12-01: making Cancel the default took Escape from it, and the red button, being
            // destructive, was never Return's. Read from the alert AppKit draws.
            let step = SwipeStep(
                words: "Unsubscribe", icon: .blocked, input: .blockSender, targets: ["thr_1"], asks: .unsubscribe)
            let view = Color.clear
                .swipeQuestion("Unsubscribe from Kestrel Roasters?", isPresented: .constant(true), presenting: step) {
                    _ in
                }
            let window = window(NSHostingView(rootView: view), titled: true)
            window.orderFront(nil)
            defer { window.close() }
            var found: [NSButton] = []
            try await waitFor {
                let sheets = [window.attachedSheet].compactMap(\.self) + NSApp.windows.filter { $0 !== window }
                found = sheets.compactMap(\.contentView).flatMap { buttons(in: $0) }
                return found.contains { $0.title == "Cancel" }
            }
            let cancel = try #require(found.first { $0.title == "Cancel" }, "\(found.map(\.title))")
            let red = try #require(found.first { $0.title == "Unsubscribe" }, "\(found.map(\.title))")
            #expect(cancel.keyEquivalent == "\u{1b}", "Escape cancels")
            #expect(red.keyEquivalent != "\r", "Return never unsubscribes")
            #expect(cancel.keyEquivalent != "\r")
            if let sheet = window.attachedSheet { window.endSheet(sheet) }
        }

        // MARK: A row that leaves

        @Test func aRowThatLeavesTheWindowMidSwipeIsToldToGoBack() throws {
            let content = NSView()
            let window = window(content)
            defer { window.close() }
            let row = TrackpadPanView(frame: CGRect(x: 0, y: 0, width: 400, height: 60))
            var told: [String] = []
            row.changed = { told.append("changed \($0)") }
            row.ended = { told.append("ended \($0) \($1)") }
            content.addSubview(row)
            let swipes = TrackpadSwipes.shared
            func scroll(_ phase: TrackpadSwipeTracker.Phase, dx: CGFloat) -> TrackpadScroll {
                TrackpadScroll(phase: phase, momentum: .none, precise: true, dx: dx, dy: 0, time: 0)
            }
            let began = swipes.handle(scroll(.began, dx: 0)) { row }
            let moved = swipes.handle(scroll(.changed, dx: 30)) { row }
            #expect(began && !moved)
            row.removeFromSuperview()
            #expect(told == ["changed 30.0", "ended 0.0 0.0"])
        }

        // MARK: Shields

        @Test func theFeedsNewPostsCapsuleShieldsThePostBeneath() async throws {
            // The re-check of 2026-12-01: a gesture over "3 new posts" swiped the post under it.
            let host = NSHostingView(
                rootView: NewPostsCapsule(count: 3) {}.frame(width: 400, height: 600, alignment: .top))
            let window = window(host)
            defer { window.close() }
            func capsule() -> CGRect? {
                // At the top of this window's content, across its middle (other suites' shields are elsewhere).
                TrackpadSwipes.shared.shields.values.first { abs($0.midX - 200) < 2 && $0.minY >= 12 && $0.maxY < 80 }
            }
            try await waitFor {
                host.layoutSubtreeIfNeeded()
                return capsule() != nil
            }
            let shield = try #require(capsule(), "\(TrackpadSwipes.shared.shields.values)")
            #expect(shield.width > 60 && shield.height > 20)
        }

        // MARK: A mail that scrolls sideways

        private func mail(in window: NSWindow) -> MailWebView {
            let mail = MailWebView(
                frame: CGRect(x: 0, y: 200, width: 400, height: 300), configuration: WKWebViewConfiguration())
            window.contentView?.addSubview(mail)
            return mail
        }

        @Test func aSwipeOverAMailThatScrollsSidewaysIsTheMails() {
            let window = window(NSView())
            defer { window.close() }
            let mail = mail(in: window)
            // AppKit's points, from the window's foot: 300 up is in the mail, 100 up is under it.
            let over = CGPoint(x: 200, y: 300)
            let under = CGPoint(x: 200, y: 100)
            #expect(TrackpadSwipes.mailScrollingSideways(at: over, in: window), "not measured yet")
            mail.pageWidth = 1_400
            #expect(TrackpadSwipes.mailScrollingSideways(at: over, in: window), "wider than the card")
            #expect(!TrackpadSwipes.mailScrollingSideways(at: under, in: window))
            mail.pageWidth = 400
            #expect(!TrackpadSwipes.mailScrollingSideways(at: over, in: window), "as wide as the card")
            mail.scrollsInside = true
            #expect(TrackpadSwipes.mailScrollingSideways(at: over, in: window), "a part scrolls sideways")
        }

        /// A Feed post's header stuck over its own wide mail (2026-12-05, the headers stick on the Mac too): AppKit
        /// finds the header's hosting view there, not the mail beneath, so a swipe begun on the header still swipes
        /// the post, as one begun on it in its place does.
        @Test func aSwipeOnAHeaderOverAWideMailIsTheHeaders() throws {
            let wide = MailWebView(frame: .zero, configuration: WKWebViewConfiguration())
            wide.pageWidth = 1_400
            let host = NSHostingView(
                rootView: ZStack(alignment: .top) {
                    PlainView(view: wide)
                    Button {
                    } label: {
                        Text(verbatim: "Coffee Roasters Monthly")
                            .frame(maxWidth: .infinity, minHeight: 40)
                            .background(Theme.card)
                    }
                    .buttonStyle(PlainControlStyle())
                }
                .frame(width: 400, height: 600))
            let window = window(host)
            defer { window.close() }
            host.layoutSubtreeIfNeeded()
            // AppKit's points, from the window's foot: 580 up is on the header, 300 up on the mail alone.
            #expect(TrackpadSwipes.mailScrollingSideways(at: CGPoint(x: 200, y: 300), in: window), "the mail")
            #expect(!TrackpadSwipes.mailScrollingSideways(at: CGPoint(x: 200, y: 580), in: window), "the header")
        }

        /// An AppKit view as it is, in SwiftUI.
        private struct PlainView: NSViewRepresentable {
            let view: NSView
            func makeNSView(context: Context) -> NSView { view }
            func updateNSView(_ view: NSView, context: Context) {}
        }

        // MARK: Measuring a mail

        private func message(_ html: String) -> Message {
            Message(
                id: "msg_1", threadId: "thr_1", inboxId: "inb_northwind", from: Address(email: "news@lumen.example"),
                date: Date(timeIntervalSince1970: 0), subject: "s", html: html)
        }

        /// `html` loaded in a mail 400 points wide, as the thread loads one, once measured: its width, and whether a
        /// part scrolls sideways.
        private func measured(_ html: String) async throws -> (width: CGFloat?, inside: Bool) {
            let window = window(NSView())
            defer { window.close() }
            let message = message(html)
            let coordinator = HTMLMailCoordinator(
                client: APIClient(server: try ServerAddress(parsing: "mail.example.com")), message: message)
            let mail = MailWebView(
                frame: CGRect(x: 0, y: 0, width: 400, height: 300),
                configuration: HTMLMail.configuration(handler: coordinator.attachments))
            mail.navigationDelegate = coordinator
            window.contentView?.addSubview(mail)
            coordinator.willLoad(mail, key: "page")
            mail.loadHTMLString(HTMLMail.document(for: message), baseURL: nil)
            try await waitFor(10) { mail.pageWidth != nil }
            return (mail.pageWidth, mail.scrollsInside)
        }

        @Test func aMailOfTextIsAsWideAsTheCard() async throws {
            let page = try await measured("<p>Your order has shipped.</p>")
            #expect(page.width == 400 && !page.inside)
        }

        @Test func aMailWiderThanTheCardIsMeasuredSo() async throws {
            let page = try await measured("<div style=\"width:1400px\">A wide newsletter</div>")
            #expect((page.width ?? 0) >= 1_400 && !page.inside)
        }

        @Test func aPartThatScrollsSidewaysOnItsOwnIsFound() async throws {
            let line = String(repeating: "let total = orders.map { $0.amount }; ", count: 30)
            let page = try await measured("<p>The log:</p><pre style=\"overflow-x:auto\">\(line)</pre>")
            #expect(page.width == 400, "the page itself stays as wide as the card")
            #expect(page.inside)
        }

        @Test func aWidePartThatIsCutOffScrollsNothing() async throws {
            let page = try await measured(
                "<div style=\"overflow:hidden\"><div style=\"width:1400px\">Cut off</div></div>")
            #expect(page.width == 400 && !page.inside)
        }

        @Test func aNewPageForgetsTheOldOnesWidthAndALateAnswerIsDropped() throws {
            let window = window(NSView())
            defer { window.close() }
            let coordinator = HTMLMailCoordinator(
                client: APIClient(server: try ServerAddress(parsing: "mail.example.com")), message: message(""))
            let mail = mail(in: window)
            coordinator.willLoad(mail, key: "first")
            coordinator.widthMeasured(["width": 1_400, "inner": true], key: "first", in: mail)
            #expect(mail.pageWidth == 1_400 && mail.scrollsInside)
            coordinator.willLoad(mail, key: "second")
            #expect(mail.pageWidth == nil && !mail.scrollsInside, "nothing known of the new page")
            coordinator.widthMeasured(["width": 1_400, "inner": true], key: "first", in: mail)
            #expect(mail.pageWidth == nil && !mail.scrollsInside, "the first page's answer, landing late")
            coordinator.widthMeasured(["width": 400, "inner": false], key: "second", in: mail)
            #expect(mail.pageWidth == 400)
        }
    }
#endif
