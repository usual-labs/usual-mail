import SwiftUI
import Testing
import UsualMailKit

@testable import UsualMailUI

/// A window without its views, for the tests of the keys at work (`KeyHand`): where it is, its list's cursor and picks,
/// and what the keys asked of it.
@MainActor
final class KeyHandWindow {
    var nav: Navigation {
        didSet {
            guard nav != oldValue else { return }
            desk.panel = nil
            if let id = nav.reading, id != oldValue.reading { cursor.opened(id) }
        }
    }
    let store: MailStore
    /// What was acted on may take longer to go from the list than in the app, while other suites are busy.
    let cursor = ListCursor(settlesAfter: .seconds(600))
    let picks = ListPicks()
    let desk = KeyDesk()
    var letters = true
    var writes = true
    /// The server lists a month's receipts.
    var savesPapers = true
    /// The reply being said aloud.
    var spoken: SpokenReplies?
    /// The page can still be scrolled.
    var hasMore = true
    /// What moved the page, and nil for each time it was held still.
    private(set) var scrolls: [KeyScroll?] = []
    var scrolled: [KeyScroll] { scrolls.compactMap { $0 } }
    private(set) var done: [(action: ActionInput, on: String)] = []
    private(set) var composed: [ComposeTarget] = []
    /// The inboxes whose receipts were asked for.
    private(set) var papers: [String?] = []
    private(set) var searches = 0
    private(set) var beeps = 0

    init(
        _ place: Place = .tab(.home), rows: [ListCursor.Row], store: MailStore,
        mail: (@MainActor (String) -> MailThread?)? = nil
    ) {
        nav = Navigation(place: place)
        self.store = store
        show(rows, mail: mail)
        cursor.sees(rows.map(\.id))
    }

    /// The list of the place showing; `mail`: what its rows stand for, where no other list has it.
    func show(_ rows: [ListCursor.Row], mail: (@MainActor (String) -> MailThread?)? = nil) {
        cursor.show(rows, in: .init(place: nav.place, inbox: nil))
        picks.show(rows, in: .init(place: nav.place, inbox: nil), mail: mail)
    }

    var hand: KeyHand {
        KeyHand(
            nav: Binding(get: { self.nav }, set: { self.nav = $0 }), store: store, cursor: cursor, picks: picks,
            desk: desk,
            letters: letters, compose: writes ? ComposeAction { self.composed.append($0) } : nil, spoken: spoken,
            openPapers: savesPapers ? OpenPapersAction { self.papers.append($0) } : nil,
            act: { self.done.append(($0, $1)) }, openSearch: { self.searches += 1 }, beep: { self.beeps += 1 })
    }

    /// Whether each key was taken.
    @discardableResult
    func press(_ keys: PressedKey...) -> [Bool] {
        keys.map { key in
            hand.hear(key) {
                scrolls.append($0)
                return hasMore
            }
        }
    }

    /// Whether every letter was taken.
    @discardableResult
    func type(_ letters: String) -> Bool {
        letters.allSatisfy { press(PressedKey(key: .types($0)))[0] }
    }
}

/// What the tests of the keys at work share.
@MainActor
protocol KeyHandTesting {}

extension KeyHandTesting {
    func rows(_ ids: String...) -> [ListCursor.Row] {
        ids.map { .init($0, id: .row($0)) }
    }

    func window(
        _ place: Place = .tab(.home), rows: [ListCursor.Row]? = nil, data: SampleData = .bundled
    ) async throws -> KeyHandWindow {
        KeyHandWindow(
            place, rows: rows ?? self.rows("thr_1", "thr_2", "thr_14"),
            store: try await MailStore.sample(data, keepsActions: true))
    }

    func thread(_ id: String, in window: KeyHandWindow) throws -> MailThread {
        try #require(window.store.lists.thread(id: id))
    }

    /// The mails the person's last action was on, once the server has done it.
    func touched(_ window: KeyHandWindow) -> [String] {
        window.store.lastAction?.records.map(\.threadId) ?? []
    }

    /// An archived mail is in none of the lists.
    func isArchived(_ id: String, in window: KeyHandWindow) -> Bool {
        window.store.lists.thread(id: id)?.done ?? true
    }
}
