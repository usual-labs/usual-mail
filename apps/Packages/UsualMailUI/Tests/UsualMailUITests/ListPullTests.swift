import SwiftUI
import Testing
import UsualMailKit

@testable import UsualMailUI

#if os(macOS)
    import AppKit
    import Synchronization
#endif

/// Pulling a list down past its top with two fingers on the Mac's trackpad checks for new mail, as the iPhone's pull
/// does (the owner's words of 2026-12-01: "also pull to refresh?", after the trackpad's swipes): it counts the moment
/// the list, fingers on, is pulled `ListPull.threshold` past its top; a flick that bounces at the top never does. What
/// the top of the list says is one thing at a time (`TopWord`, the review of `842aac1`).
struct ListPullTests {
    @Test func aPullWithTheFingersOnChecksOnceAsItPassesTheThreshold() {
        // As the iPhone's refresh control: at once, not on letting go, and once a pull.
        var pull = ListPull()
        pull.interacting(true)
        let short = pull.scrolled(overscroll: 30)
        #expect(!short && pull.words(checking: false) == ListPull.pullWords)
        let passes = pull.scrolled(overscroll: ListPull.threshold)
        #expect(passes)
        #expect(pull.words(checking: false) == nil, "the check's own spinner says the rest")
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
        #expect(!bounce && pull.words(checking: false) == nil)
    }

    @Test func aListScrolledDownIsNoPull() {
        var pull = ListPull()
        pull.interacting(true)
        let down = pull.scrolled(overscroll: -400)
        #expect(!down && pull.overscroll == 0 && pull.words(checking: false) == nil)
    }

    @Test func aPullSaysNothingOfItsOwnWhileACheckIsUnderWay() {
        var pull = ListPull()
        pull.interacting(true)
        _ = pull.scrolled(overscroll: 20)
        #expect(pull.words(checking: false) == ListPull.pullWords)
        #expect(pull.words(checking: true) == nil, "the check's words have the top")
    }

    @Test func theTopOfAListSaysOneThingAtATime() {
        // The review of 842aac1: four capsules shared one place. A check first, then a pull, then the server out of
        // reach; the Feed's new posts give way to any.
        let unreached = "Usual Mail couldn't reach your server."
        #expect(TopWord.shown(checking: true, pulling: ListPull.pullWords, unreached: unreached) == .checking)
        #expect(
            TopWord.shown(checking: false, pulling: ListPull.pullWords, unreached: unreached)
                == .pulling(ListPull.pullWords))
        #expect(TopWord.shown(checking: false, pulling: nil, unreached: unreached) == .unreached(unreached))
        #expect(TopWord.shown(checking: false, pulling: nil, unreached: nil) == nil)
        #expect(TopWord.checking.words == "Checking for mail…")
        #expect(NewPostsCapsule.shows(waiting: 3, under: nil))
        #expect(!NewPostsCapsule.shows(waiting: 3, under: .checking))
        #expect(!NewPostsCapsule.shows(waiting: 3, under: .unreached(unreached)))
        #expect(!NewPostsCapsule.shows(waiting: 0, under: nil))
    }

    @Test func voiceOverHearsTheCheckStartAfterWhatItIsSaying() {
        let words = TopWord.checkingAnnouncement
        #expect(String(words.characters) == "Checking for mail…")
        #expect(words.accessibilitySpeechAnnouncementPriority == .low)
    }

    @Test func onlyTrackingOrInteractingIsTheFingersOnTheList() {
        // With real event times the scroll turns `decelerating` as the fingers leave (the review of 842aac1).
        #expect(ListPull.fingersOn(.tracking) && ListPull.fingersOn(.interacting))
        #expect(!ListPull.fingersOn(.decelerating) && !ListPull.fingersOn(.animating) && !ListPull.fingersOn(.idle))
    }

    @Test func aSmallTugSaysNothing() {
        var pull = ListPull()
        pull.interacting(true)
        _ = pull.scrolled(overscroll: 6)
        #expect(pull.words(checking: false) == nil)
        _ = pull.scrolled(overscroll: 7)
        #expect(pull.words(checking: false) == ListPull.pullWords)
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

            /// The list scrolled `y` points down into it, at rest.
            func scroll(to y: CGFloat) async throws {
                guard let scroll = scrollView else { return }
                scroll.contentView.scroll(to: NSPoint(x: 0, y: y))
                scroll.reflectScrolledClipView(scroll.contentView)
                try await Task.sleep(for: .milliseconds(150))
            }

            /// Fingers on the trackpad moving the content `delta` points a step for `steps` steps, then off.
            /// Its events' times are 16 milliseconds apart whatever the run's load, as a trackpad's are, and it waits
            /// for a quiet main thread first (a busy machine made pulls miss: the final check of 2026-12-01).
            func pull(_ delta: Int32, steps: Int = 8, lift: Bool = true) async throws {
                try await quiet()
                guard let scroll = scrollView else { return }
                let start = clock_gettime_nsec_np(CLOCK_UPTIME_RAW)
                let at = { (step: Int) in start + UInt64(step) * 16_000_000 }
                scroll.scrollWheel(with: Self.wheel(phase: 1, delta: 0, at: at(0)))
                for step in 1...steps {
                    scroll.scrollWheel(with: Self.wheel(phase: 2, delta: delta, at: at(step)))
                    try await Task.sleep(for: .milliseconds(16))
                }
                if lift { scroll.scrollWheel(with: Self.wheel(phase: 4, delta: 0, at: at(steps))) }
                try await Task.sleep(for: .milliseconds(120))
            }

            /// A brisk stroke and the fingers off at once: `steps` events of `delta` 16 milliseconds apart by their
            /// times, sent together; AppKit glides on from there.
            func flick(_ delta: Int32, steps: Int) async throws {
                guard let scroll = scrollView else { return }
                let start = clock_gettime_nsec_np(CLOCK_UPTIME_RAW)
                let at = { (step: Int) in start + UInt64(step) * 16_000_000 }
                scroll.scrollWheel(with: Self.wheel(phase: 1, delta: 0, at: at(0)))
                for step in 1...steps { scroll.scrollWheel(with: Self.wheel(phase: 2, delta: delta, at: at(step))) }
                scroll.scrollWheel(with: Self.wheel(phase: 4, delta: 0, at: at(steps)))
                try await Task.sleep(for: .milliseconds(120))
            }

            /// Waits, at most ten seconds, until the main thread has been free for a while: AppKit's glide runs on it,
            /// and hardly moves while the rest of the test run holds it.
            func quiet() async throws {
                var calm = 0
                let deadline = ContinuousClock.now + .seconds(10)
                while calm < 10, ContinuousClock.now < deadline {
                    let asked = ContinuousClock.now
                    try await Task.sleep(for: .milliseconds(10))
                    calm = ContinuousClock.now - asked < .milliseconds(14) ? calm + 1 : 0
                }
            }

            /// Waits for the rubber band to spring back to the top, at most two seconds.
            func settle() async throws {
                for _ in 0..<40 where (scrollView?.contentView.bounds.origin.y ?? 0) < 0 {
                    try await Task.sleep(for: .milliseconds(50))
                }
                // SwiftUI's scroll callbacks can come a little after the band, on a busy machine.
                try await Task.sleep(for: .milliseconds(150))
            }

            func close() { window.contentView = nil }

            /// A trackpad's event, at the time it is sent: with no time (0), AppKit neither glides after the fingers
            /// leave nor reports the scroll `decelerating` (the review of `842aac1`; known-issues.md).
            private static func wheel(
                phase: Int64, momentum: Int64 = 0, delta: Int32,
                at time: UInt64 = clock_gettime_nsec_np(CLOCK_UPTIME_RAW)
            ) -> NSEvent {
                let event = CGEvent(
                    scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 1, wheel1: delta, wheel2: 0, wheel3: 0)!
                event.setIntegerValueField(.scrollWheelEventIsContinuous, value: 1)
                event.setIntegerValueField(.scrollWheelEventScrollPhase, value: phase)
                event.setIntegerValueField(.scrollWheelEventMomentumPhase, value: momentum)
                event.location = CGPoint(x: 200, y: 300)
                event.timestamp = CGEventTimestamp(time)
                return NSEvent(cgEvent: event)!
            }

            private static func scrollViews(in view: NSView) -> [NSScrollView] {
                (view as? NSScrollView).map { [$0] } ?? view.subviews.flatMap { scrollViews(in: $0) }
            }
        }

        /// Counts the checks a pull asks for, and how far past its top the list has been.
        @MainActor
        private final class Checks {
            var count = 0
            var deepest: CGFloat = 0
        }

        @MainActor
        private static func list(_ checks: Checks, rows: Int = 40) -> some View {
            self.rows(rows)
                .pullsToCheck { checks.count += 1 }
                .onScrollGeometryChange(for: CGFloat.self) {
                    -($0.contentOffset.y + $0.contentInsets.top)
                } action: {
                    checks.deepest = max(checks.deepest, $1)
                }
        }

        /// What the top of the list has said, in order (`topWord`).
        @MainActor
        private final class Tops {
            var seen: [TopWord?] = []
            var now: TopWord? { seen.last ?? nil }
        }

        /// A list that notes what its top says.
        private struct TopProbe: View {
            let tops: Tops
            @Environment(\.topWord) private var top

            var body: some View {
                ListPullTests.rows(40)
                    .onChange(of: top, initial: true) { _, now in tops.seen.append(now) }
            }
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
            try await waitUntil("the pull checked") { checks.count == 1 }
            #expect(checks.count == 1)
            try await hosted.settle()
            try await hosted.pull(30, steps: 24)
            try await waitUntil("the next pull checked") { checks.count == 2 }
            #expect(checks.count == 2, "the next pull checks again")
        }

        @MainActor
        @Test func aPullShortOfTheThresholdChecksNothing() async throws {
            // 12 steps: about 25 points past the top.
            let checks = Checks()
            let hosted = Hosted(Self.list(checks))
            defer { hosted.close() }
            try await hosted.pull(30, steps: 12)
            try await hosted.settle()
            #expect(checks.count == 0)
        }

        @MainActor
        @Test func aShortListPullsToo() async throws {
            // Two rows, as an almost empty Screening: the rubber band still pulls.
            let checks = Checks()
            let hosted = Hosted(Self.list(checks, rows: 2))
            defer { hosted.close() }
            try await hosted.pull(30, steps: 24)
            try await waitUntil("the pull checked") { checks.count == 1 }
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
        @Test func aFlickThatBouncesAtTheTopChecksNothing() async throws {
            // The review of 842aac1: from 250 points down, a brisk stroke up and the fingers off. AppKit's glide
            // carries the list into its top and the band bounces past the threshold, the scroll `decelerating`. A busy
            // run can hold the glide short of the top, so it flicks again, at most four times, until a bounce passes.
            let checks = Checks()
            let hosted = Hosted(Self.list(checks))
            defer { hosted.close() }
            for _ in 0..<4 where checks.deepest <= ListPull.threshold {
                try await hosted.quiet()
                try await hosted.scroll(to: 250)
                try await hosted.flick(150, steps: 3)
                try await hosted.settle()
            }
            #expect(checks.deepest > ListPull.threshold, "it bounced \(checks.deepest) points")
            #expect(checks.count == 0)
        }

        @MainActor
        @Test func theTopOfTheListSaysThePullThenTheCheckThenWhyItFailed() async throws {
            let gate = Gate()
            let client = APIClient(
                server: try ServerAddress(parsing: "mail.example.com"), token: "t", transport: gate)
            let now = SampleData.bundled.now
            let store = MailStore(client: client, local: try await LocalStore.sample(), clock: { now })
            await store.loadFromDisk()
            let tops = Tops()
            let hosted = Hosted(TopProbe(tops: tops).checksForMail(nil).environment(store))
            defer {
                gate.open()
                hosted.close()
            }
            try await hosted.pull(30, steps: 24)
            #expect(tops.seen.contains(.pulling(ListPull.pullWords)))
            try await waitUntil("the check is under way") { tops.now == .checking }
            let checking = tops.seen.count
            try await hosted.settle()
            // A pull while it checks says nothing of its own.
            try await hosted.pull(30, steps: 24)
            #expect(tops.seen.dropFirst(checking).allSatisfy { $0 == .checking }, "\(tops.seen)")
            gate.open()
            try await waitUntil("why it failed") {
                if case .unreached = tops.now { true } else { false }
            }
        }

        @MainActor
        @Test func aListWithRoomAboveItsFirstRowCountsFromThatRow() async throws {
            // Lists with a bar over their top keep room above the first row; at rest that isn't a pull.
            let checks = Checks()
            let hosted = Hosted(
                Self.rows(40).contentMargins(.top, 60, for: .scrollContent).pullsToCheck { checks.count += 1 })
            defer { hosted.close() }
            try await hosted.pull(30, steps: 12)
            try await hosted.settle()
            #expect(checks.count == 0)
            try await hosted.settle()
            try await hosted.pull(30, steps: 24)
            try await waitUntil("the pull checked") { checks.count == 1 }
            #expect(checks.count == 1)
        }

        @MainActor
        @Test func aListScrolledUpTheOtherWayChecksNothing() async throws {
            let checks = Checks()
            let hosted = Hosted(Self.list(checks))
            defer { hosted.close() }
            try await hosted.pull(-30)
            try await Task.sleep(for: .milliseconds(500))
            #expect(checks.count == 0)
        }
    #endif
}
