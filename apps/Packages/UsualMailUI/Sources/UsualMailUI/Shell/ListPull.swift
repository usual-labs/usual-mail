import SwiftUI

/// A list pulled down past its top with two fingers on the Mac's trackpad, to check for new mail as the iPhone's pull
/// does (the owner's words of 2026-12-01: "also pull to refresh?", after the trackpad's row swipes). As the iPhone's
/// refresh control, it checks once, the moment a pull with the fingers on the list passes `threshold` points past its
/// top, not when they let go: the check starts as soon as the pull asks for it. Once the fingers leave (the scroll
/// turns `decelerating` as the band springs back) or the list is back at its top, the next pull can check again. A
/// flick that bounces at the top is `decelerating`, no fingers on the list, so it never counts.
/// The Mac's rubber band gives about a point for every 15 points the fingers scroll (seen in the tests), so the
/// threshold is lower than the iPhone's. Kept apart from the view so it is tested.
struct ListPull: Equatable {
    /// How far past its top a pull goes to check.
    static let threshold: CGFloat = 36
    /// How far past its top before the list says anything.
    static let quiet: CGFloat = 6

    /// How far the list is pulled past its top, in points (0 when it isn't).
    private(set) var overscroll: CGFloat = 0
    private(set) var fingersOn = false
    /// This pull has checked.
    private(set) var checked = false

    /// What the top of the list says while it is pulled, before it checks; nothing while a check is under way
    /// (`checking`), whose own words have the top (`TopWord`).
    func words(checking: Bool) -> String? {
        guard fingersOn, !checked, !checking, overscroll > Self.quiet else { return nil }
        return Self.pullWords
    }

    static let pullWords = "Pull to check for mail"

    /// The list is scrolled `overscroll` past its top (below 0: scrolled down into it): true when this pull, fingers
    /// on, has just passed the threshold, to check.
    mutating func scrolled(overscroll: CGFloat) -> Bool {
        self.overscroll = max(0, overscroll)
        if self.overscroll == 0 { checked = false }
        guard fingersOn, !checked, self.overscroll >= Self.threshold else { return false }
        checked = true
        return true
    }

    /// Whether a scroll phase is the fingers on the list: `tracking` or `interacting`. Once they leave, the scroll is
    /// `decelerating` while the band springs back or the glide goes on; a flick that bounces at the top is too.
    static func fingersOn(_ phase: ScrollPhase) -> Bool {
        phase == .tracking || phase == .interacting
    }

    /// The fingers came onto the list or left it; leaving ends the pull.
    mutating func interacting(_ on: Bool) {
        fingersOn = on
        if !on { checked = false }
    }
}

extension View {
    /// On the Mac, a list that calls `check` when pulled down past its top with two fingers (`ListPull`), and puts what
    /// its top says while it is pulled in `words` (none while `checking`), for the one capsule there (`TopWord`); the
    /// iPhone pulls with `refreshable` instead. The scroll view it reads is the list's own, inside this view.
    @ViewBuilder func pullsToCheck(
        checking: Bool = false, words: Binding<String?>? = nil, _ check: @escaping @MainActor () -> Void
    ) -> some View {
        #if os(macOS)
            modifier(PullsToCheck(checking: checking, words: words, check: check))
        #else
            self
        #endif
    }
}

#if os(macOS)
    private struct PullsToCheck: ViewModifier {
        let checking: Bool
        let words: Binding<String?>?
        let check: @MainActor () -> Void
        @State private var pull = ListPull()

        func body(content: Content) -> some View {
            content
                .onScrollGeometryChange(for: CGFloat.self) {
                    -($0.contentOffset.y + $0.contentInsets.top)
                } action: { _, overscroll in
                    if pull.scrolled(overscroll: overscroll) { check() }
                }
                .onScrollPhaseChange { _, phase in
                    pull.interacting(ListPull.fingersOn(phase))
                }
                .onChange(of: pull.words(checking: checking), initial: true) { _, now in
                    if let words, words.wrappedValue != now { words.wrappedValue = now }
                }
        }
    }
#endif
