import SwiftUI
import UsualMailKit

/// A mail row's right-click menu (owner's request of 2026-11-18: "add a menu on right click, to put some quick actions
/// there"), on the rows of Home, Receipts, Notifications, To reply, Pinned, Snoozed and the Inbox page, and on Feed's
/// post headers, in groups: open; read or unread; archive; reply later, pin and snooze, in the mail page's words
/// (`BarAction`), with the way back for a mail already there; move to another category; then block the sender and
/// move to the trash. Each choice is the person's own action, so the undo strip says what happened. On a notification
/// group's row the choices act on every thread in the group, and read or unread follows the group (`unread`).
enum RowMenu {
    enum Item: Hashable {
        /// Opens the mail, as a click does.
        case open
        case act(String, ActionInput, destructive: Bool = false)
        /// One of several choices with the current one ticked; choosing the current one does nothing.
        case pick(String, ActionInput, current: Bool)
        case menu(String, [Item])
        case divider

        var isDestructive: Bool {
            if case .act(_, _, true) = self { true } else { false }
        }
    }

    /// The categories a person can move a mail to, in the menu's order. Nobody can choose `unknown`, and a one-time
    /// code isn't offered.
    static let destinations: [UsualMailKit.Category] = [.conversation, .newsletter, .receipt, .invoice, .notification]

    /// The menu for `thread`; `unread` is whether the row reads as unread, the thread's own state unless given (a
    /// group's row: any of its threads). A thread that waits to come back at `now` can be unsnoozed, and snoozed again
    /// to change its time.
    /// On a server with Tasks (`tasks`), "Add to Tasks" or "Not a task" as the mail page's menu offers them, by the
    /// Tasks rows (`index`, `TaskRules.menuChoice`).
    static func items(
        for thread: MailThread, unread: Bool? = nil, now: Date, calendar: Calendar = .current, tasks: Bool = false,
        index: TaskRowIndex = TaskRowIndex()
    ) -> [Item] {
        let read: Item = (unread ?? thread.unread) ? .act("Mark as read", .read) : .act("Mark as unread", .unread)
        // Reply later and pin as the mail page's buttons say them: "Remove from To reply" and "Unpin" for a mail
        // already there.
        let stacks = [BarAction.replyLater, .pin].compactMap { item($0.button(for: thread, now: now)) }
        let snooze = SnoozeChoice.choices(now: now, calendar: calendar).map {
            Item.act($0.title, $0.input)
        }
        var later: [Item] = stacks + [.menu("Snooze", snooze)]
        // A mail that waits to come back can also be unsnoozed, as the mail page's snooze button then does.
        let unsnooze = BarAction.snooze.button(for: thread, now: now)
        if unsnooze.chosen, let item = item(unsnooze) { later.append(item) }
        let moveTo = destinations.map {
            Item.pick(WhyWords.title($0), .categorize($0), current: thread.category == $0)
        }
        var last: [Item] = []
        // A thread of only the mailbox's own mail has no sender to block.
        if thread.sender != nil { last.append(.act("Block sender", .blockSender, destructive: true)) }
        last.append(.act("Move to Trash", .trash, destructive: true))
        // Archive, or for a mail already done (only search finds one), "Move to Inbox", as the mail page says it.
        let archive = BarAction.archive.button(for: thread, now: now)
        let choice = TaskRules.menuChoice(
            for: thread, index: index, today: CalendarDay(now, in: calendar.timeZone), tasks: tasks)
        let task: [Item] =
            choice.map { [$0 == .add ? .act("Add to Tasks", .task()) : .act("Not a task", .notTask)] } ?? []
        let groups: [[Item]] = [
            [.open],
            [read],
            [.act(archive.title, archive.input ?? .done)],
            later,
            task,
            [.menu("Move to", moveTo)],
            last,
        ].filter { !$0.isEmpty }
        return Array(groups.joined(separator: [.divider]))
    }

    /// The threads a row menu's choice acts on: the row's own (`threads`: its thread, or a notification group's), and
    /// for "Not a task" on a mail in a Tasks row every thread of that row, as on the mail page and Home's rows
    /// (`TaskRules.together`; the final review of 2026-12-05: Search's, the Inbox page's and the Feed's menus took the
    /// task off the one mail, leaving the row).
    static func targets(of action: ActionInput, for thread: MailThread, threads: [String], index: TaskRowIndex)
        -> [String]
    {
        guard action == .notTask, let row = index.row(of: thread.id) else { return threads }
        return row.threadIDs
    }

    /// A mail page button as a menu item: its words and its action. None for a button that opens a menu instead.
    private static func item(_ button: BarButton) -> Item? {
        button.input.map { .act(button.title, $0) }
    }
}

/// The menu for a row, with the task's choice on a server with Tasks (`MailStore.hasTasks`). It does what is chosen
/// itself, as the person's own action, on the threads `RowMenu.targets` names, then runs `acted`.
private struct RowMenuContent: View {
    let thread: MailThread
    let unread: Bool?
    let now: Date
    let threads: [String]
    let open: () -> Void
    let acted: (() -> Void)?
    @Environment(MailStore.self) private var store
    @Environment(\.taskRows) private var taskRows

    var body: some View {
        RowMenuItems(
            items: RowMenu.items(for: thread, unread: unread, now: now, tasks: store.hasTasks, index: taskRows),
            open: open
        ) { action in
            let ids = RowMenu.targets(of: action, for: thread, threads: threads, index: taskRows)
            Task {
                await store.perform(action, together: ids)
                acted?()
            }
        }
    }
}

/// The menu's items as a macOS menu: buttons, ticks for the current choice, submenus and separators.
struct RowMenuItems: View {
    let items: [RowMenu.Item]
    let open: () -> Void
    let act: (ActionInput) -> Void

    var body: some View {
        ForEach(Array(items.enumerated()), id: \.offset) { _, item in
            switch item {
            case .open:
                Button("Open", action: open)
            case .act(let title, let input, let destructive):
                Button(title, role: destructive ? .destructive : nil) { act(input) }
            case .pick(let title, let input, let current):
                Toggle(title, isOn: Binding(get: { current }, set: { _ in if !current { act(input) } }))
            case .menu(let title, let inner):
                Menu(title) { RowMenuItems(items: inner, open: open, act: act) }
            case .divider:
                Divider()
            }
        }
    }
}

extension View {
    /// The row's right-click menu for `thread`, read or unread as `unread` says when given. Right-clicking only shows
    /// it; choosing an item acts, as the person's own action, on the threads the row stands for (`threads`: the thread
    /// alone unless given, as a notification group's row gives its group's), "Not a task" on its Tasks row
    /// (`RowMenu.targets`), then runs `acted` (search asks its results again). The snooze times, and whether the
    /// thread still waits to come back, are worked out for `now` (the store's, where the row has it) when the menu is
    /// drawn.
    func rowMenu(
        for thread: MailThread, unread: Bool? = nil, now: Date = Date(), threads: [String]? = nil,
        open: @escaping () -> Void, acted: (() -> Void)? = nil
    ) -> some View {
        contextMenu {
            RowMenuContent(
                thread: thread, unread: unread, now: now, threads: threads ?? [thread.id], open: open, acted: acted)
        }
    }
}
