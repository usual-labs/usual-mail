import SwiftUI
import UsualMailKit

/// Does what the keys ask in the mail window, on the open mail, the picked rows or the chosen one, as the bar's buttons
/// and the row's menu would.
@MainActor
struct KeyHand {
    let nav: Binding<Navigation>
    let store: MailStore
    let cursor: ListCursor
    let picks: ListPicks
    let desk: KeyDesk
    var taskRows = TaskRowIndex()
    var letters = true
    var compose: ComposeAction? = nil
    /// The reply being said aloud, whose card has the keys while it is there.
    var spoken: SpokenReplies? = nil
    var openPapers: OpenPapersAction? = nil
    /// Does something to the open mail, from the list it came from (`MailWindow.act`).
    let act: (ActionInput, String) -> Void
    /// Search, its field ready.
    let openSearch: () -> Void
    /// Says there is nothing to take back.
    var beep: () -> Void = {}

    /// Takes a key pressed in the window; `scroll` moves what is on the card, false when it can't go further, and with
    /// nil holds it still where a key was moving it. False for a key that asks for nothing here, which goes on as if
    /// nobody had heard it: the Mac beeps.
    func hear(_ press: PressedKey, scroll: (KeyScroll?) -> Bool) -> Bool {
        if desk.panel != nil {
            switch desk.answer(press) {
            case .nothing: break
            case .close: desk.panel = nil
            case .choose(let choice): snooze(choice)
            }
            return true
        }
        if let spoken, spoken.reply != nil {
            hear(press, for: spoken, scroll: scroll)
            return true
        }
        let going = desk.takeGoing()
        guard let key = MailKey(press, letters: letters, going: going) else { return false }
        // Held down, a key does its work once, unless it moves.
        if press.repeats, !key.goesOn { return true }
        if key == .go {
            desk.startGoing()
            return true
        }
        guard let step = KeyStep(key, at: place) else { return false }
        return take(step, scroll: scroll)
    }

    /// A key while a reply is said: Return has it written, Space stops and goes on, Esc puts it away. Of the others only
    /// those that move through the mail behind the card do anything.
    private func hear(_ press: PressedKey, for spoken: SpokenReplies, scroll: (KeyScroll?) -> Bool) {
        switch press.key {
        case .return, .space, .escape:
            // Held down, once.
            guard !press.repeats else { return }
            if press.key == .return { return spoken.done() }
            if press.key == .escape { return spoken.close() }
            spoken.reply?.speaking.toggle()
        default:
            guard let key = MailKey(press, letters: letters), let step = KeyStep(key, at: place) else { return }
            switch step {
            case .move, .scroll: _ = take(step, scroll: scroll)
            default: break
            }
        }
    }

    /// What a key finds in the window now.
    var place: KeyPlace {
        let nav = nav.wrappedValue
        let hasRows = cursor.list?.place == nav.place && !cursor.rows.isEmpty
        let row = nav.reading == nil && hasRows ? cursor.target : nil
        let mail = nav.reading.map(store.openMail) ?? row?.mail.flatMap(listed)
        let picked = nav.reading == nil && picks.isPicking ? PickedMails(picks.mails(in: store)) : nil
        let sorted = picked ?? PickedMails(mail.map { [$0] } ?? [])
        let unread =
            picked?.mails.contains(where: \.unread) ?? row?.threads.contains { listed($0)?.unread == true }
            ?? mail?.unread ?? false
        // To reply's own lists: of several, when the same side owes every answer.
        let owes = Set(sorted.mails.map { $0.stack == .replyLater ? nil : $0.answerOwedBy })
        let owedBy = nav.place == .toReply && nav.reading == nil && owes.count == 1 ? owes.first ?? nil : nil
        return KeyPlace(
            reading: nav.reading != nil,
            covering: nav.sender != nil,
            searching: nav.place == .search && nav.reading == nil,
            hasRows: hasRows,
            hasRow: row != nil,
            canPick: nav.reading == nil && picks.list?.place == nav.place && !picks.rows.isEmpty,
            mail: mail,
            picked: picked,
            unread: unread,
            read: picked?.mails.contains { !$0.unread } ?? !unread,
            owedBy: owedBy,
            answers: store.answers(to: mail),
            task: sorted.task(index: taskRows, today: CalendarDay(store.now, in: .current), tasks: store.hasTasks),
            tasks: store.hasTasks,
            writes: compose != nil,
            profile: nav.activeProfile,
            now: store.now)
    }

    /// A mail of the list on show; its rows may stand for mail that no other list has.
    private func listed(_ id: String) -> MailThread? {
        picks.list == cursor.list ? picks.mail(id, in: store) : store.lists.thread(id: id)
    }

    /// What the menus do here: write from the profile showing, answer the open mail or the chosen row, save a month's
    /// receipts, and show the keys.
    var commands: MailCommands {
        var commands = MailCommands(showKeys: { desk.panel = .keys })
        let nav = nav.wrappedValue
        if let openPapers { commands.savePapers = { [profile = nav.activeProfile] in openPapers(inbox: profile) } }
        guard let compose else { return commands }
        commands.write = { [profile = nav.activeProfile] in compose(.new(inboxId: profile)) }
        // Read by the window's body, so the menus follow the choice.
        guard nav.reading != nil || cursor.chosen != nil else { return commands }
        let here = place
        // Whether a chosen row's mail reaches more people than its sender isn't known until it is opened.
        commands.answers =
            here.reading ? here.answers : Answer.allCases.filter { KeyStep(.answer($0), at: here) != nil }
        commands.answer = { answer in
            if let step = KeyStep(.answer(answer), at: place) { _ = take(step) }
        }
        return commands
    }

    func take(_ step: KeyStep, scroll: (KeyScroll?) -> Bool = { _ in false }) -> Bool {
        if case .scroll(let how) = step {
            guard scroll(how) else { return false }
            // The list went on without the chosen row.
            if nav.wrappedValue.reading == nil { cursor.scrolledByHand() }
            return true
        }
        // Whatever else they ask is about what they see now.
        _ = scroll(nil)
        switch step {
        case .move(let by): return move(by)
        case .open:
            guard let row = cursor.target else { return false }
            open(row)
        case .back: withAnimation(Motion.move) { nav.wrappedValue.back() }
        case .hide: return cursor.hide()
        case .pick:
            guard let row = cursor.target else { return false }
            picks.toggle(row.id)
        case .stretch(let by): return stretch(by)
        case .pickAll: picks.pickAll()
        case .unpick: picks.clear()
        case .scroll: break
        case .act(let action):
            guard let target else { return false }
            act(action, on: target)
        case .snooze:
            guard let target else { return false }
            desk.panel = .snooze(.init(place.sorted, on: target, now: store.now))
        case .compose(let target):
            guard let compose else { return false }
            compose(target)
        case .undo: undo()
        case .search: openSearch()
        case .help: desk.panel = .keys
        case .go(let place): go(to: place)
        }
        return true
    }

    /// The open mail, else the picked rows, else the chosen one.
    private var target: KeyDesk.Target? {
        if let reading = nav.wrappedValue.reading { return .open(reading) }
        return picks.isPicking ? .picks : cursor.target.map { .row($0) }
    }

    /// The keys go on to the next row and pick it with the one they were on.
    private func stretch(_ step: Int) -> Bool {
        let start = cursor.target
        guard cursor.move(step), let row = cursor.target else { return false }
        if let start { picks.stretch(to: row.id, walkingFrom: start.id) } else { picks.stretch(to: row.id) }
        return true
    }

    /// From row to row, or from the open mail to the next one of its list.
    private func move(_ step: Int) -> Bool {
        let nav = nav.wrappedValue
        guard cursor.list?.place == nav.place else { return false }
        guard let reading = nav.reading else { return cursor.move(step) }
        guard let row = cursor.walk(step, from: reading) else { return false }
        open(row)
        return true
    }

    /// As a click on the row: a group's opens its newest mail and marks the others read.
    private func open(_ row: ListCursor.Row) {
        switch row.opens {
        case .draft(let id):
            if let draft = store.lists.drafts(inbox: nil).first(where: { $0.id == id }) {
                compose?(store.composeTarget(for: draft))
            }
        case .mail(let id):
            let threads = row.threads.compactMap(listed)
            let unread = threads.count > 1 ? threads.filter { $0.unread && !$0.screened }.map(\.id) : []
            if !unread.isEmpty { Task { await store.markRead(opening: unread) } }
            withAnimation(Motion.move) { nav.wrappedValue.open(id) }
        }
    }

    private func act(_ action: ActionInput, on target: KeyDesk.Target) {
        switch target {
        case .open(let id): act(action, id)
        case .picks:
            if let row = cursor.target, picks.holds(row.id) { cursor.acted(on: row) }
            picks.act(action, in: store, index: taskRows)
        case .row(let row):
            guard let id = row.mail, let mail = listed(id) else { return }
            cursor.acted(on: row)
            // In Screening it is about the sender, whom one mail names.
            let ids = RowMenu.targets(
                of: action, for: mail, threads: mail.screened ? [id] : row.threads, index: taskRows)
            Task { await store.perform(action, together: ids) }
        }
    }

    /// The time chosen in the panel, with a key or a click.
    func snooze(_ choice: KeyDesk.Snoozing.Choice) {
        guard case .snooze(let snoozing) = desk.panel else { return }
        desk.panel = nil
        act(choice.input, on: snoozing.target)
    }

    /// The strip says what was taken back; its row is chosen where the list has it.
    private func undo() {
        Task {
            switch await store.undoNewest() {
            case .action:
                if let step = store.undoneStep, step.outcome == .undone { cursor.returned(step.threadIDs) }
            case .mail(let draft): compose?(store.composeTarget(for: draft))
            case .nothing: beep()
            }
        }
    }

    /// As the tabs and the rail go there, each stack as it was left; where the window is already, back to its list.
    private func go(to place: Place) {
        withAnimation(Motion.move) {
            let here = nav.wrappedValue.place == place
            nav.wrappedValue.show(place)
            if here, nav.wrappedValue.reading != nil { nav.wrappedValue.back() }
        }
    }
}
