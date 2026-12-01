import CoreGraphics

/// One two-finger trackpad gesture over a row, on the Mac (the owner's words of 2026-12-01: "also the swipe controls on
/// iphone should also be on mac. user can swipe with trackpad"): whether the row takes it, how far the fingers have
/// gone sideways and, at its end, how fast they were going, so `SwipeRow` reads it as it reads a finger on the iPhone
/// (`SwipeDrag`). A gesture is undecided until it has gone `decides` points; the row takes it when it went more
/// sideways than up or down (by `sideways`, as the iPhone's pan decides), and the list keeps it otherwise. What the row
/// took, the momentum after it included, the list gets with nothing in it, so it doesn't drift. Kept apart from AppKit
/// so it is tested.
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
    }

    /// How far a gesture goes, up or down and sideways together, before it is decided.
    static let decides: CGFloat = 4
    /// How much more sideways than up or down a gesture goes for the row to take it.
    static let sideways: CGFloat = 1.2
    /// How far back its speed is read at its end, in seconds.
    static let speedWindow: Double = 0.1

    private enum State {
        case idle
        case deciding(dx: CGFloat, dy: CGFloat)
        case scrolling
        case swiping(translation: CGFloat, samples: [(time: Double, translation: CGFloat)])
        /// The momentum after a swipe, still the row's.
        case coasting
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
            state = .swiping(translation: sumX, samples: [(time, sumX)])
            return .moved(sumX)
        case (.swiping(let translation, var samples), .changed):
            let moved = translation + dx
            samples.append((time, moved))
            samples.removeAll { $0.time < time - Self.speedWindow }
            state = .swiping(translation: moved, samples: samples)
            return .moved(moved)
        case (.swiping(let translation, var samples), .ended):
            samples.append((time, translation + dx))
            samples.removeAll { $0.time < time - Self.speedWindow }
            state = .coasting
            return .ended(translation + dx, Self.speed(samples))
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

    /// Points a second, from the first and last of `samples`; 0 when they are at one moment.
    private static func speed(_ samples: [(time: Double, translation: CGFloat)]) -> CGFloat {
        guard let first = samples.first, let last = samples.last, last.time > first.time else { return 0 }
        return (last.translation - first.translation) / CGFloat(last.time - first.time)
    }

    /// Which of `frames` a gesture at `point` belongs to: the smallest that holds it (a notification group's row holds
    /// its older rows), or none.
    static func innermost(_ frames: [CGRect], containing point: CGPoint) -> Int? {
        frames.indices.filter { frames[$0].contains(point) }
            .min { frames[$0].width * frames[$0].height < frames[$1].width * frames[$1].height }
    }
}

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

    /// The Mac's trackpad swipes on rows: one watch on the app's scroll events, while any row can be swiped. A gesture
    /// that begins over a row, from the trackpad (precise, with phases; a mouse's wheel only scrolls), goes to the
    /// innermost row under the pointer, in the part of it the list shows (`visibleRect`); `TrackpadSwipeTracker` decides
    /// whether the row takes it. What the row takes, the list still gets, with nothing in it, so its own gesture begins
    /// and ends as AppKit expects.
    @MainActor
    final class TrackpadSwipes {
        static let shared = TrackpadSwipes()

        private let views = NSHashTable<TrackpadPanView>.weakObjects()
        private var monitor: Any?
        private var owner: TrackpadPanView?
        private var tracker = TrackpadSwipeTracker()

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
            if owner === view { owner = nil }
            guard views.count == 0, let monitor else { return }
            NSEvent.removeMonitor(monitor)
            self.monitor = nil
        }

        private func handle(_ event: NSEvent) -> NSEvent? {
            guard event.hasPreciseScrollingDeltas else { return event }
            if !event.momentumPhase.isEmpty {
                let outcome = tracker.momentum(ending: event.momentumPhase.contains(.ended), time: event.timestamp)
                return outcome == .pass ? event : Self.empty(event)
            }
            let phase = Self.phase(event.phase)
            if phase == .began {
                // A row still out when a new gesture begins (its end never came) goes back first.
                if tracker.abandon() { owner?.ended(0, 0) }
                owner = row(under: event)
                // A gesture away from every row starts afresh, so no row holds its momentum.
                if owner == nil { tracker = TrackpadSwipeTracker() }
            }
            guard let owner else { return event }
            // The fingers' way: with natural scrolling the content follows them, so the deltas do; without, they don't.
            let way: CGFloat = event.isDirectionInvertedFromDevice ? 1 : -1
            let outcome = tracker.gesture(
                phase, dx: event.scrollingDeltaX * way, dy: event.scrollingDeltaY, time: event.timestamp)
            switch outcome {
            case .pass: return event
            case .hold: return Self.empty(event)
            case .moved(let translation): owner.changed(translation)
            case .ended(let translation, let velocity): owner.ended(translation, velocity)
            }
            return Self.empty(event)
        }

        /// The innermost row under the event, in its window and in the part of it the list shows (`visibleRect`, which
        /// in a SwiftUI list can reach past the row, cut to the row's own bounds). An event without its window (one
        /// posted to the app, as the checks do) is placed by where it is on the screen.
        private func row(under event: NSEvent) -> TrackpadPanView? {
            let found =
                event.window
                ?? NSApp.windows.first { $0.isVisible && $0.frame.contains(event.locationInWindow) }
            guard let window = found else { return nil }
            let point =
                event.window != nil ? event.locationInWindow : window.convertPoint(fromScreen: event.locationInWindow)
            let rows = views.allObjects.filter { $0.window === window && !$0.isHiddenOrHasHiddenAncestor }
            let frames = rows.map { row in
                let shown = row.bounds.intersection(row.visibleRect)
                return shown.isEmpty ? .zero : row.convert(shown, to: nil)
            }
            return TrackpadSwipeTracker.innermost(frames, containing: point).map { rows[$0] }
        }

        private static func phase(_ phase: NSEvent.Phase) -> TrackpadSwipeTracker.Phase {
            if phase.contains(.began) { return .began }
            if phase.contains(.changed) { return .changed }
            if phase.contains(.ended) { return .ended }
            if phase.contains(.cancelled) { return .cancelled }
            return .other
        }

        /// The event with nothing in it: its phases kept, every delta 0.
        private static func empty(_ event: NSEvent) -> NSEvent? {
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
