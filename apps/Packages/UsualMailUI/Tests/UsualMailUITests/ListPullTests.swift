import SwiftUI
import Testing
import UsualMailKit

@testable import UsualMailUI

#if os(macOS)
    import AppKit
    import Synchronization
#endif

/// Pulling a list down past its top with two fingers on the Mac's trackpad checks for new mail, as the iPhone's pull
/// does (the owner's words of 2026-12-01: "also pull to refresh?", after the trackpad's swipes): it counts once the
/// list is pulled `ListPull.threshold` past its top and the fingers let go there; a flick that bounces at the top never
/// does.
struct ListPullTests {
    @Test func aPullWithTheFingersOnChecksOnceAsItPassesTheThreshold() {
        // As the iPhone's refresh control: at once, not on letting go, and once a pull.
        var pull = ListPull()
        pull.interacting(true)
        let short = pull.scrolled(overscroll: 30)
        #expect(!short && pull.words == "Pull to check for mail")
        let passes = pull.scrolled(overscroll: ListPull.threshold)
        #expect(passes)
        #expect(pull.words == nil, "the check's own spinner says the rest")
        let again = pull.scrolled(overscroll: 80)
        #expect(!again, "once a pull")
        pull.interacting(false)
        pull.interacting(true)
        let next = pull.scrolled(overscroll: ListPull.threshold + 1)
        #expect(next, "the next pull checks again")
    }

    @Test func aListBackAtItsTopEndsThePullThoughTheFingersSeemOn() {
        // The system keeps saying the fingers are on until the rubber band has sprung back.
        var pull = ListPull()
        pull.interacting(true)
        let first = pull.scrolled(overscroll: 50)
        _ = pull.scrolled(overscroll: 12)
        let halfway = pull.scrolled(overscroll: 50)
        #expect(first && !halfway, "still the same pull")
        _ = pull.scrolled(overscroll: 0)
        let next = pull.scrolled(overscroll: 50)
        #expect(next)
    }

    @Test func aPullShortOfTheThresholdChecksNothing() {
        var pull = ListPull()
        pull.interacting(true)
        let near = pull.scrolled(overscroll: ListPull.threshold - 0.5)
        #expect(!near)
    }

    @Test func aFlickThatBouncesAtTheTopNeverChecks() {
        // No fingers on the list: the bounce's overscroll is the momentum's.
        var pull = ListPull()
        let bounce = pull.scrolled(overscroll: 120)
        #expect(!bounce && pull.words == nil)
    }

    @Test func aListScrolledDownIsNoPull() {
        var pull = ListPull()
        pull.interacting(true)
        let down = pull.scrolled(overscroll: -400)
        #expect(!down && pull.overscroll == 0 && pull.words == nil)
    }

    @Test func aSmallTugSaysNothing() {
        var pull = ListPull()
        pull.interacting(true)
        _ = pull.scrolled(overscroll: 6)
        #expect(pull.words == nil)
        _ = pull.scrolled(overscroll: 7)
        #expect(pull.words == "Pull to check for mail")
    }

    #if os(macOS)
        /// A list in an offscreen window, pulled with the trackpad's phased events sent to its scroll view.
        @MainActor
        private final class Hosted {
            let host: NSHostingView<AnyView>
            let window: NSWindow

            init(_ view: some View) {
                let frame = CGRect(x: 0, y: 0, width: 402, height: 600)
                host = NSHostingView(rootView: AnyView(view))
                host.frame = frame
                window = NSWindow(contentRect: frame, styleMask: [.borderless], backing: .buffered, defer: true)
                window.contentView = host
                host.layoutSubtreeIfNeeded()
            }

            var scrollView: NSScrollView? { Self.scrollViews(in: host).last }

            /// Fingers on the trackpad moving the content `delta` points a step for `steps` steps, then off.
            func pull(_ delta: Int32, steps: Int = 8, lift: Bool = true) async throws {
                guard let scroll = scrollView else { return }
                scroll.scrollWheel(with: Self.wheel(phase: 1, delta: 0))
                for _ in 0..<steps {
                    scroll.scrollWheel(with: Self.wheel(phase: 2, delta: delta))
                    try await Task.sleep(for: .milliseconds(16))
                }
                if lift { scroll.scrollWheel(with: Self.wheel(phase: 4, delta: 0)) }
                try await Task.sleep(for: .milliseconds(120))
            }

            /// Waits for the rubber band to spring back to the top, at most two seconds.
            func settle() async throws {
                for _ in 0..<40 where (scrollView?.contentView.bounds.origin.y ?? 0) < 0 {
                    try await Task.sleep(for: .milliseconds(50))
                }
            }

            func close() { window.contentView = nil }

            private static func wheel(phase: Int64, delta: Int32) -> NSEvent {
                let event = CGEvent(
                    scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 1, wheel1: delta, wheel2: 0, wheel3: 0)!
                event.setIntegerValueField(.scrollWheelEventIsContinuous, value: 1)
                event.setIntegerValueField(.scrollWheelEventScrollPhase, value: phase)
                event.location = CGPoint(x: 200, y: 300)
                return NSEvent(cgEvent: event)!
            }

            private static func scrollViews(in view: NSView) -> [NSScrollView] {
                (view as? NSScrollView).map { [$0] } ?? view.subviews.flatMap { scrollViews(in: $0) }
            }
        }

        /// Counts the checks a pull asks for.
        @MainActor
        private final class Checks {
            var count = 0
        }

        @MainActor
        private static func list(_ checks: Checks, rows: Int = 40) -> some View {
            self.rows(rows).pullsToCheck { checks.count += 1 }
        }

        /// As `Pages` puts it: the modifier on the list's own view, the scroll view inside it.
        @MainActor
        private static func rows(_ count: Int) -> some View {
            VStack {
                ScrollView {
                    LazyVStack(spacing: 8) {
                        ForEach(0..<count, id: \.self) { Text("Row \($0)").frame(maxWidth: .infinity, minHeight: 40) }
                    }
                }
            }
        }

        /// A server whose syncs are counted and, with every other request, wait until `open`, then fail as an
        /// unreachable server's do.
        private final class Gate: HTTPTransport, Sendable {
            private let state = Mutex((syncs: 0, open: false))

            var syncs: Int { state.withLock { $0.syncs } }
            func open() { state.withLock { $0.open = true } }

            func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
                if request.url?.path.hasSuffix("/sync") == true { state.withLock { $0.syncs += 1 } }
                while !state.withLock({ $0.open }) { try await Task.sleep(for: .milliseconds(10)) }
                throw URLError(.notConnectedToInternet)
            }

            func stream(for request: URLRequest) async throws -> (
                HTTPURLResponse, AsyncThrowingStream<Data, any Error>
            ) {
                throw URLError(.notConnectedToInternet)
            }
        }

        @MainActor
        @Test func aListPulledDownPastItsTopChecksOnce() async throws {
            // 30 points a step for 24 steps pulls the rubber band about 49 points past the top.
            let checks = Checks()
            let hosted = Hosted(Self.list(checks))
            defer { hosted.close() }
            try await hosted.pull(30, steps: 24)
            #expect(checks.count == 1)
            try await hosted.settle()
            try await hosted.pull(30, steps: 24)
            #expect(checks.count == 2, "the next pull checks again")
        }

        @MainActor
        @Test func aPullShortOfTheThresholdChecksNothing() async throws {
            // 12 steps: about 25 points past the top.
            let checks = Checks()
            let hosted = Hosted(Self.list(checks))
            defer { hosted.close() }
            try await hosted.pull(30, steps: 12)
            #expect(checks.count == 0)
        }

        @MainActor
        @Test func aShortListPullsToo() async throws {
            // Two rows, as an almost empty Screening: the rubber band still pulls.
            let checks = Checks()
            let hosted = Hosted(Self.list(checks, rows: 2))
            defer { hosted.close() }
            try await hosted.pull(30, steps: 24)
            #expect(checks.count == 1)
        }

        @MainActor
        @Test func aPulledListAsksTheServerOnceUntilItAnswers() async throws {
            // The pages' own modifier on the Mac: a pull while the check waits asks nothing more.
            let gate = Gate()
            let client = APIClient(
                server: try ServerAddress(parsing: "mail.example.com"), token: "t", transport: gate)
            let now = SampleData.bundled.now
            let store = MailStore(client: client, local: try await LocalStore.sample(), clock: { now })
            await store.loadFromDisk()
            let hosted = Hosted(Self.rows(40).checksForMail(nil).environment(store))
            defer {
                gate.open()
                hosted.close()
            }
            try await hosted.pull(30, steps: 24)
            try await waitUntil("the pull asked the server to sync") { gate.syncs > 0 }
            let asked = gate.syncs
            try await hosted.settle()
            try await hosted.pull(30, steps: 24)
            #expect(gate.syncs == asked, "still checking")
            gate.open()
            try await waitUntil("the check is over") { !store.isRefreshing }
            try await Task.sleep(for: .milliseconds(200))
            try await hosted.settle()
            try await hosted.pull(30, steps: 24)
            try await waitUntil("the next pull asked again") { gate.syncs > asked }
        }

        @MainActor
        @Test func aListWithRoomAboveItsFirstRowCountsFromThatRow() async throws {
            // Lists with a bar over their top keep room above the first row; at rest that isn't a pull.
            let checks = Checks()
            let hosted = Hosted(
                Self.rows(40).contentMargins(.top, 60, for: .scrollContent).pullsToCheck { checks.count += 1 })
            defer { hosted.close() }
            try await hosted.pull(30, steps: 12)
            #expect(checks.count == 0)
            try await hosted.settle()
            try await hosted.pull(30, steps: 24)
            #expect(checks.count == 1)
        }

        @MainActor
        @Test func aListScrolledUpTheOtherWayChecksNothing() async throws {
            let checks = Checks()
            let hosted = Hosted(Self.list(checks))
            defer { hosted.close() }
            try await hosted.pull(-30)
            #expect(checks.count == 0)
        }
    #endif
}
