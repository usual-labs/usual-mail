import SwiftUI

/// A list pulled down past its top with two fingers on the Mac's trackpad, to check for new mail as the iPhone's pull
/// does (the owner's words of 2026-12-01: "also pull to refresh?", after the trackpad's row swipes). As the iPhone's
/// refresh control, it checks once, the moment a pull with the fingers on the list passes `threshold` points past its
/// top; once the fingers leave or the list is back at its top, the next pull can check again. A flick that bounces at
/// the top has no fingers on the list, so it never counts. The system reports the fingers on the list until the
/// rubber band has sprung back (seen in the tests), so the list's coming back to its top also ends a pull.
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

    /// What the top of the list says while it is pulled, before it checks.
    var words: String? {
        guard fingersOn, !checked, overscroll > Self.quiet else { return nil }
        return "Pull to check for mail"
    }

    /// The list is scrolled `overscroll` past its top (below 0: scrolled down into it): true when this pull, fingers
    /// on, has just passed the threshold, to check.
    mutating func scrolled(overscroll: CGFloat) -> Bool {
        self.overscroll = max(0, overscroll)
        if self.overscroll == 0 { checked = false }
        guard fingersOn, !checked, self.overscroll >= Self.threshold else { return false }
        checked = true
        return true
    }

    /// The fingers came onto the list or left it; leaving ends the pull.
    mutating func interacting(_ on: Bool) {
        fingersOn = on
        if !on { checked = false }
    }
}

extension View {
    /// On the Mac, a list that calls `check` when pulled down past its top with two fingers (`ListPull`), with a word at
    /// its top while it is pulled; the iPhone pulls with `refreshable` instead. The scroll view it reads
    /// is the list's own, inside this view.
    @ViewBuilder func pullsToCheck(_ check: @escaping @MainActor () -> Void) -> some View {
        #if os(macOS)
            modifier(PullsToCheck(check: check))
        #else
            self
        #endif
    }
}

#if os(macOS)
    private struct PullsToCheck: ViewModifier {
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
                    pull.interacting(phase == .tracking || phase == .interacting)
                }
                .overlay(alignment: .top) {
                    if let words = pull.words {
                        PullWord(words: words)
                            .transition(.opacity)
                    }
                }
                .animation(Motion.reveal, value: pull.words)
        }
    }

    /// The word at the top of a pulled list, in a small glass capsule; with a spinner while it checks.
    struct PullWord: View {
        let words: String
        var busy = false

        var body: some View {
            HStack(spacing: 6) {
                if busy {
                    ProgressView().controlSize(.small)
                } else {
                    Image(systemName: "arrow.down")
                        .font(.system(size: 11, weight: .semibold))
                }
                Text(verbatim: words)
                    .font(Theme.sans(12))
            }
            .foregroundStyle(Theme.ink)
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            .glassEffect(.regular.tint(.white.opacity(0.6)), in: Capsule())
            .padding(.top, 12)
            .accessibilityElement(children: .combine)
        }
    }
#endif
