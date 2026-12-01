import CoreGraphics

/// One two-finger trackpad gesture over a row, on the Mac (the owner's words of 2026-12-01: "also the swipe controls on
/// iphone should also be on mac. user can swipe with trackpad"): whether the row takes it, how far the fingers have
/// gone sideways and, at its end, how fast they were going, so `SwipeRow` reads it as it reads a finger on the iPhone
/// (`SwipeDrag`). A gesture is undecided until it has gone `decides` points (the first trackpad events are the noisiest
/// about their way); the row takes it when it went more sideways than up or down (by `sideways`, as the iPhone's pan
/// decides), and the list keeps it otherwise. A row whose gesture turns mostly up or down while the row has never gone
/// far from its place (`handsBack`) gives it back to the list; one that went farther keeps it, even swinging back
/// through its place to the other side, as a finger does on the iPhone (the re-check of 2026-12-01). A flick counts
/// only after `flickTravel` points, so a small fast brush does nothing. What the row took, the momentum after it
/// included, the list gets with nothing in it, so it doesn't drift. Kept apart from AppKit so it is tested (the review
/// of 2026-12-01).
struct TrackpadSwipeTracker {
    /// A scroll event's phase, as AppKit gives it (`NSEvent.phase`).
    enum Phase: Equatable {
        case began, changed, ended, cancelled, other
    }

    /// What becomes of an event.
    enum Outcome: Equatable {
        /// The list's: the event goes on as it is.
        case pass
        /// The row's, with nothing new for it: the list gets it with nothing in it.
        case hold
        /// The row's: it is drawn this far from its place (the fingers' way, before `SwipeDrag.offset`).
        case moved(CGFloat)
        /// The row's last: how far it went and how fast the fingers were going, in points a second (0, 0 when cancelled).
        case ended(CGFloat, CGFloat)
        /// The row lets go (it goes back to its place) and the list takes the gesture from here, this event included.
        case released
    }

    /// How far a gesture goes, up or down and sideways together, before it is decided.
    static let decides: CGFloat = 10
    /// How much more sideways than up or down a gesture goes for the row to take it.
    static let sideways: CGFloat = 1.2
    /// How much more up or down than sideways a row's gesture goes, while the row has stayed within `handsBackWithin`
    /// of its place the whole gesture, for the list to take it back.
    static let handsBack: CGFloat = 2
    static let handsBackWithin: CGFloat = 20
    /// How far the fingers go sideways before their speed can carry a swipe on (a flick).
    static let flickTravel: CGFloat = 26
    /// How far back its speed is read at its end, in seconds.
    static let speedWindow: Double = 0.1

    private enum State {
        case idle
        case deciding(dx: CGFloat, dy: CGFloat)
        case scrolling
        /// `farthest`: how far from its place the row has been in this gesture.
        case swiping(translation: CGFloat, vertical: CGFloat, farthest: CGFloat, samples: [Sample])
        /// The momentum after a swipe, still the row's.
        case coasting
    }

    private struct Sample {
        let time: Double
        let translation: CGFloat
    }

    private var state = State.idle

    /// A gesture's event: `dx` the fingers' way sideways (right above 0), `dy` up or down, `time` in seconds.
    mutating func gesture(_ phase: Phase, dx: CGFloat, dy: CGFloat, time: Double) -> Outcome {
        if phase == .began { state = .deciding(dx: 0, dy: 0) }
        switch (state, phase) {
        case (.deciding(let x, let y), .began), (.deciding(let x, let y), .changed):
            let (sumX, sumY) = (x + dx, y + dy)
            guard abs(sumX) + abs(sumY) >= Self.decides else {
                state = .deciding(dx: sumX, dy: sumY)
                return .pass
            }
            guard abs(sumX) > abs(sumY) * Self.sideways else {
                state = .scrolling
                return .pass
            }
            state = .swiping(
                translation: sumX, vertical: sumY, farthest: abs(sumX), samples: Self.recorded([], time, sumX))
            return .moved(sumX)
        case (.swiping(let translation, let vertical, let farthest, let samples), .changed):
            let (moved, upDown) = (translation + dx, vertical + dy)
            let reach = max(farthest, abs(moved))
            if reach < Self.handsBackWithin, abs(upDown) > abs(moved) * Self.handsBack {
                state = .scrolling
                return .released
            }
            state = .swiping(
                translation: moved, vertical: upDown, farthest: reach, samples: Self.recorded(samples, time, moved))
            return .moved(moved)
        case (.swiping(let translation, _, _, let samples), .ended):
            let moved = translation + dx
            state = .coasting
            let speed = abs(moved) < Self.flickTravel ? 0 : Self.speed(Self.recorded(samples, time, moved))
            return .ended(moved, speed)
        case (.swiping, .cancelled):
            state = .coasting
            return .ended(0, 0)
        case (.swiping, _):
            return .hold
        case (_, .ended), (_, .cancelled):
            if case .coasting = state { return .hold }
            state = .idle
            return .pass
        default:
            return .pass
        }
    }

    /// A gesture that begins while a row is still out (its end never came): whether one was, so it goes back.
    mutating func abandon() -> Bool {
        guard case .swiping = state else { return false }
        state = .idle
        return true
    }

    /// A momentum event after the fingers left (`ending` its last): the row's after a swipe, the list's otherwise.
    mutating func momentum(ending: Bool, time: Double) -> Outcome {
        guard case .coasting = state else { return .pass }
        if ending { state = .idle }
        return .hold
    }

    /// `samples` with one more, and only those within `speedWindow` of it.
    private static func recorded(_ samples: [Sample], _ time: Double, _ translation: CGFloat) -> [Sample] {
        (samples + [Sample(time: time, translation: translation)]).filter { $0.time >= time - speedWindow }
    }

    /// Points a second, from the first and last of `samples`; 0 when they are at one moment.
    private static func speed(_ samples: [Sample]) -> CGFloat {
        guard let first = samples.first, let last = samples.last, last.time > first.time else { return 0 }
        return (last.translation - first.translation) / CGFloat(last.time - first.time)
    }

    /// Which of `frames` a gesture at `point` belongs to: the smallest that holds it, or none. Rows don't hold rows
    /// today; should one ever, the inner one is the one under the pointer.
    static func innermost(_ frames: [CGRect], containing point: CGPoint) -> Int? {
        frames.indices.filter { frames[$0].contains(point) }
            .min { frames[$0].width * frames[$0].height < frames[$1].width * frames[$1].height }
    }

    /// Whether a point in a window's coordinates (from its foot, as AppKit gives them) lies in any of `shields`, frames
    /// from the top of a content view `contentHeight` tall (as SwiftUI's global space gives them).
    static func shielded(_ point: CGPoint, by shields: some Sequence<CGRect>, contentHeight: CGFloat) -> Bool {
        let fromTop = CGPoint(x: point.x, y: contentHeight - point.y)
        return shields.contains { $0.contains(fromTop) }
    }

    /// The fingers' way sideways from a scroll's horizontal delta: with natural scrolling the content follows the
    /// fingers, so the delta does; without it, the delta goes the other way.
    static func fingers(deltaX: CGFloat, inverted: Bool) -> CGFloat {
        inverted ? deltaX : -deltaX
    }
}

/// A scroll event as the routing reads it: its phase, its momentum, whether it is a trackpad's (precise, with phases),
/// the fingers' way sideways, up or down, and its time.
struct TrackpadScroll: Equatable {
    enum Momentum: Equatable {
        case none, moving, ending
    }

    var phase: TrackpadSwipeTracker.Phase
    var momentum: Momentum
    var precise: Bool
    var dx: CGFloat
    var dy: CGFloat
    var time: Double
}

/// Which row a trackpad gesture goes to, and what becomes of each event (`TrackpadSwipes`, without AppKit, so it is
/// tested): the row under the pointer when the gesture begins (`rowAt`), the tracker's say from there, and a row still
/// out when a new gesture begins, or when the row leaves the window, going back to its place.
struct TrackpadRouting<Row: AnyObject> {
    /// What a row is told.
    enum Call: Equatable {
        case changed(CGFloat)
        case ended(CGFloat, CGFloat)
    }

    /// What becomes of the event, and what the rows are told.
    struct Routed {
        /// The event goes on as it is (`true`), or with nothing in it.
        var passes: Bool
        var calls: [(row: Row, call: Call)] = []
    }

    private(set) weak var owner: Row?
    private var tracker = TrackpadSwipeTracker()

    mutating func route(_ scroll: TrackpadScroll, rowAt: () -> Row?) -> Routed {
        guard scroll.precise else { return Routed(passes: true) }
        if scroll.momentum != .none {
            return Routed(passes: tracker.momentum(ending: scroll.momentum == .ending, time: scroll.time) == .pass)
        }
        var calls: [(row: Row, call: Call)] = []
        if scroll.phase == .began {
            // A row still out when a new gesture begins (its end never came) goes back first.
            if tracker.abandon(), let owner { calls.append((owner, .ended(0, 0))) }
            owner = rowAt()
            // A gesture away from every row starts afresh, so no row holds its momentum.
            if owner == nil { tracker = TrackpadSwipeTracker() }
        }
        guard let owner else { return Routed(passes: true, calls: calls) }
        switch tracker.gesture(scroll.phase, dx: scroll.dx, dy: scroll.dy, time: scroll.time) {
        case .pass: return Routed(passes: true, calls: calls)
        case .hold: return Routed(passes: false, calls: calls)
        case .moved(let translation): calls.append((owner, .changed(translation)))
        case .ended(let translation, let velocity): calls.append((owner, .ended(translation, velocity)))
        case .released: return Routed(passes: true, calls: calls + [(owner, .ended(0, 0))])
        }
        return Routed(passes: false, calls: calls)
    }

    /// `row` left the window: whether it was out, so it goes back; the gesture is over for it. A swipe's momentum stays
    /// held (a flick that archives a row in Receipts or Notifications removes it mid-momentum: the re-check of
    /// 2026-12-01 saw the rest scroll the list).
    mutating func removed(_ row: Row) -> Bool {
        guard owner === row else { return false }
        owner = nil
        return tracker.abandon()
    }
}

#if canImport(SwiftUI)
    import SwiftUI

    extension View {
        /// On the Mac, a part of the window drawn over the list (the undo strip, the open rail) where a trackpad
        /// gesture never swipes the row beneath (the review of 2026-12-01); nothing on the iPhone. Only its frame is
        /// kept, so it draws nothing (a view of AppKit's in the rail changed how the rail renders).
        @ViewBuilder func trackpadSwipeShield() -> some View {
            #if os(macOS)
                modifier(TrackpadShield())
            #else
                self
            #endif
        }
    }
#endif

#if os(macOS)
    import AppKit
    import SwiftUI

    /// A row's way into the Mac's trackpad swipes (`TrackpadSwipes`): `changed` with how far the fingers have gone
    /// sideways, `ended` with how far they went and how fast, as `HorizontalPan` does on the iPhone. It sits behind the
    /// row and never takes a click.
    struct TrackpadPan: NSViewRepresentable {
        let changed: (CGFloat) -> Void
        let ended: (CGFloat, CGFloat) -> Void

        func makeNSView(context: Context) -> TrackpadPanView {
            let view = TrackpadPanView()
            view.changed = changed
            view.ended = ended
            return view
        }

        func updateNSView(_ view: TrackpadPanView, context: Context) {
            view.changed = changed
            view.ended = ended
        }
    }

    /// The row's place in the window, for `TrackpadSwipes` to find under the pointer.
    final class TrackpadPanView: NSView {
        var changed: (CGFloat) -> Void = { _ in }
        var ended: (CGFloat, CGFloat) -> Void = { _, _ in }

        override func hitTest(_ point: NSPoint) -> NSView? { nil }

        override func viewDidMoveToWindow() {
            super.viewDidMoveToWindow()
            if window != nil { TrackpadSwipes.shared.add(self) } else { TrackpadSwipes.shared.remove(self) }
        }
    }

    /// A shield's place in the window (`trackpadSwipeShield`), in SwiftUI's global space, kept while it shows.
    struct TrackpadShield: ViewModifier {
        @State private var id = UUID()

        func body(content: Content) -> some View {
            content
                .onGeometryChange(for: CGRect.self) {
                    $0.frame(in: .global)
                } action: {
                    TrackpadSwipes.shared.shields[id] = $0
                }
                .onDisappear { TrackpadSwipes.shared.shields[id] = nil }
        }
    }

    extension TrackpadScroll {
        /// A scroll event as AppKit gives it: precise only with phases (a mouse's wheel has neither).
        init(_ event: NSEvent) {
            let momentum: Momentum =
                event.momentumPhase.isEmpty ? .none : event.momentumPhase.contains(.ended) ? .ending : .moving
            self.init(
                phase: Self.phase(event.phase), momentum: momentum,
                precise: event.hasPreciseScrollingDeltas && !(event.phase.isEmpty && event.momentumPhase.isEmpty),
                dx: TrackpadSwipeTracker.fingers(
                    deltaX: event.scrollingDeltaX, inverted: event.isDirectionInvertedFromDevice),
                dy: event.scrollingDeltaY, time: event.timestamp)
        }

        static func phase(_ phase: NSEvent.Phase) -> TrackpadSwipeTracker.Phase {
            if phase.contains(.began) { return .began }
            if phase.contains(.changed) { return .changed }
            if phase.contains(.ended) { return .ended }
            if phase.contains(.cancelled) { return .cancelled }
            return .other
        }
    }

    /// The Mac's trackpad swipes on rows: one watch on the app's scroll events, while any row can be swiped. A gesture
    /// that begins over a row, from the trackpad (precise, with phases; a mouse's wheel only scrolls), goes to the
    /// innermost row under the pointer, in the part of it the list shows (`visibleRect`, cut to the row's bounds), unless
    /// a shield is over it (`trackpadSwipeShield`) or it is over a mail that scrolls sideways (`MailWebView`, a page
    /// wider than the card, or one not measured yet), which keeps it (the review of 2026-12-01: a wide newsletter in the
    /// Feed swiped its post). `TrackpadRouting` decides the rest. What the row takes, the list still gets, with nothing
    /// in it, so its own gesture begins and ends as AppKit expects.
    @MainActor
    final class TrackpadSwipes {
        static let shared = TrackpadSwipes()

        private let views = NSHashTable<TrackpadPanView>.weakObjects()
        /// The shields' frames, by the shield (`TrackpadShield`).
        var shields: [UUID: CGRect] = [:]
        private var monitor: Any?
        private var routing = TrackpadRouting<TrackpadPanView>()

        func add(_ view: TrackpadPanView) {
            views.add(view)
            guard monitor == nil else { return }
            // AppKit calls a local monitor on the main thread, with events that aren't Sendable.
            monitor = NSEvent.addLocalMonitorForEvents(matching: .scrollWheel) { event in
                nonisolated(unsafe) let event = event
                nonisolated(unsafe) var result: NSEvent? = event
                MainActor.assumeIsolated { result = TrackpadSwipes.shared.handle(event) }
                return result
            }
        }

        func remove(_ view: TrackpadPanView) {
            views.remove(view)
            // A row that leaves the window mid-swipe goes back to its place.
            if routing.removed(view) { view.ended(0, 0) }
            guard views.count == 0, let monitor else { return }
            NSEvent.removeMonitor(monitor)
            self.monitor = nil
        }

        private func handle(_ event: NSEvent) -> NSEvent? {
            handle(TrackpadScroll(event)) { row(under: event) } ? event : Self.empty(event)
        }

        /// Routes one scroll and tells the rows; whether the list gets it as it is.
        func handle(_ scroll: TrackpadScroll, rowAt: () -> TrackpadPanView?) -> Bool {
            let routed = routing.route(scroll, rowAt: rowAt)
            for (row, call) in routed.calls {
                switch call {
                case .changed(let translation): row.changed(translation)
                case .ended(let translation, let velocity): row.ended(translation, velocity)
                }
            }
            return routed.passes
        }

        /// The innermost row under the event, in its window and in the part of it the list shows, unless a shield or a
        /// mail that scrolls sideways is there. An event without its window (one posted to the app, as the checks do) is
        /// placed by where it is on the screen.
        private func row(under event: NSEvent) -> TrackpadPanView? {
            let found =
                event.window
                ?? NSApp.windows.first { $0.isVisible && $0.frame.contains(event.locationInWindow) }
            guard let window = found else { return nil }
            let point =
                event.window != nil ? event.locationInWindow : window.convertPoint(fromScreen: event.locationInWindow)
            let height = window.contentView?.bounds.height ?? window.frame.height
            if TrackpadSwipeTracker.shielded(point, by: shields.values, contentHeight: height) { return nil }
            if Self.mailScrollingSideways(at: point, in: window) { return nil }
            let rows = views.allObjects.filter { $0.window === window && !$0.isHiddenOrHasHiddenAncestor }
            return TrackpadSwipeTracker.innermost(Self.shown(rows, in: window), containing: point).map { rows[$0] }
        }

        /// Each view's part the window shows (`visibleRect`, which in a SwiftUI list can reach past the view, cut to its
        /// bounds), in the window's coordinates; nothing for a view of another window or hidden.
        private static func shown(_ views: [NSView], in window: NSWindow) -> [CGRect] {
            views.map { view in
                guard view.window === window, !view.isHiddenOrHasHiddenAncestor else { return .zero }
                let shown = view.bounds.intersection(view.visibleRect)
                return shown.isEmpty ? .zero : view.convert(shown, to: nil)
            }
        }

        /// Whether the view under `point` is in a mail that keeps sideways scrolling (`MailWebView.keepsSideways`).
        static func mailScrollingSideways(at point: CGPoint, in window: NSWindow) -> Bool {
            guard let content = window.contentView else { return false }
            var view = content.hitTest(content.superview?.convert(point, from: nil) ?? point)
            while let current = view {
                if let mail = current as? MailWebView { return mail.keepsSideways }
                view = current.superview
            }
            return false
        }

        /// The event with nothing in it: its phases kept, every delta 0. Setting the line deltas is what does it: on macOS
        /// 26 CoreGraphics then zeroes the point and fixed-point deltas too (seen in the tests' mutations); they are set
        /// anyway, should another version keep them apart.
        static func empty(_ event: NSEvent) -> NSEvent? {
            guard let copy = event.cgEvent?.copy() else { return nil }
            for field: CGEventField in [
                .scrollWheelEventDeltaAxis1, .scrollWheelEventDeltaAxis2, .scrollWheelEventPointDeltaAxis1,
                .scrollWheelEventPointDeltaAxis2,
            ] {
                copy.setIntegerValueField(field, value: 0)
            }
            for field: CGEventField in [.scrollWheelEventFixedPtDeltaAxis1, .scrollWheelEventFixedPtDeltaAxis2] {
                copy.setDoubleValueField(field, value: 0)
            }
            return NSEvent(cgEvent: copy)
        }
    }
#endif
