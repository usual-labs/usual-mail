import SwiftUI
import UsualMailKit

#if os(macOS)
    import AppKit
#endif

/// How the app goes away and comes back, for the store and the Feed (the reviews of 2026-11-29), on both platforms; the
/// windows only say when (`PhoneWindow`'s scene phase, `MailWindow`'s `appearsActive`). Here rather than in the
/// iPhone's window, so the Mac's test run compiles and tests it.
@MainActor
struct Comeback {
    /// How long a return waits for its refresh before leaving the Feed as it is, its "new posts" capsule saying what
    /// came: on a stalled network a re-split minutes later would move the feed under the person.
    static let refreshLimit: Duration = .seconds(30)

    /// Since when it has been away.
    private(set) var away = FeedSeen.Away()

    /// The iPhone's scene moved to `phase` at `now`. In the background iOS stops the connection and no event that comes
    /// meanwhile is sent again, so the copy may fall behind: the store says so (`MailStore.markBehind()`) and the Feed
    /// holds its marks until a refresh has brought it level. Back in front, the event stream connects again at once (a
    /// connection that died meanwhile may not have said so, `MailStore.reconnect()`), a refresh starts and is waited for
    /// at most `refreshLimit`; after five minutes away the Feed is then shown afresh (`FeedSeen.cameBack`). Becoming
    /// inactive only (Control Center, the notification shade, Face ID) keeps the connection and changes nothing.
    /// Returns the return's work, for tests.
    @discardableResult
    mutating func phone(_ phase: ScenePhase, at now: Date, store: MailStore, feed: FeedSeen) -> Task<Void, Never>? {
        switch phase {
        case .background:
            away.left(at: now)
            store.markBehind()
            return nil
        case .active:
            guard let gone = away.back(at: now) else { return nil }
            store.reconnect()
            return Task { await feed.cameBack(after: gone) { await store.refresh(within: Self.refreshLimit) } }
        default:
            return nil
        }
    }

    /// The Mac's window became the key one of the app in front (`active`), or stopped being it, at `now`. Its
    /// connection stays up, so a short time away changes nothing; after five minutes or more (another app, the Mac
    /// asleep) the copy may be behind: the store says so and connects its event stream again (`MailStore.reconnect()`),
    /// a refresh starts, and the Feed is shown afresh once it has come, as on the iPhone. Returns the return's work,
    /// for tests.
    @discardableResult
    mutating func mac(active: Bool, at now: Date, store: MailStore, feed: FeedSeen) -> Task<Void, Never>? {
        guard active else {
            away.left(at: now)
            return nil
        }
        guard let gone = away.back(at: now), gone >= FeedSeen.resplitAfter else { return nil }
        store.reconnect()
        return Task { await feed.cameBack(after: gone) { await store.refresh(within: Self.refreshLimit) } }
    }

    /// The Mac goes to sleep at `now`: away from here, whether or not its window stays the key one. A window already
    /// away keeps the time it went.
    mutating func macSleeps(at now: Date) {
        away.left(at: now)
    }

    /// The Mac woke at `now` (the review of 0.1.9), its window the key one or not (`active`). The window may have stayed
    /// the key one through the sleep, so `mac(active:)` hears nothing, and the connection may have died without a
    /// word, to be found out only by its 90-second silence: the copy is behind and the event stream connects again at
    /// once (`MailStore.reconnect()`), one refresh starts (`FeedSeen.cameBack`'s; the connection's own follows), and
    /// after five minutes asleep (or away before it) the Feed is shown afresh once it has come. A window not the key
    /// one is still away from now on, so coming back to it later counts from the wake (the review of 0.1.10). Returns
    /// that work, for tests.
    @discardableResult
    mutating func macWoke(at now: Date, active: Bool, store: MailStore, feed: FeedSeen) -> Task<Void, Never> {
        let gone = away.back(at: now) ?? 0
        if !active { away.left(at: now) }
        store.reconnect()
        return Task { await feed.cameBack(after: gone) { await store.refresh(within: Self.refreshLimit) } }
    }
}

#if os(macOS)
    /// The Mac going to sleep and waking (`NSWorkspace`'s notifications, posted on its own centre), for `Comeback`;
    /// `center` is the tests' own.
    struct SleepAndWake: ViewModifier {
        var center = NSWorkspace.shared.notificationCenter
        let sleeps: () -> Void
        let wakes: () -> Void

        func body(content: Content) -> some View {
            content
                .onReceive(center.publisher(for: NSWorkspace.willSleepNotification)) { _ in sleeps() }
                .onReceive(center.publisher(for: NSWorkspace.didWakeNotification)) { _ in wakes() }
        }
    }
#endif
