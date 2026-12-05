import SwiftUI
import UsualMailKit

/// The Tasks tab (the owner's request of 2026-12-05: everything that needs doing or has a due date, "tasks need a check
/// button", easy to go through without noise), on a server with Tasks (`MailStore.hasTasks`): the threads with an open
/// task in Overdue, Today, Tomorrow, This week, Later and No date (`TaskSections`), re-sorted each minute so the
/// sections move on at midnight and an appointment whose day has passed goes back to Updates. Each row is Home's row
/// with the task's words (what to do and when over who and what about, `TaskWords`) and its check at the right end
/// (`TaskCheck`: done, which archives, with the undo strip). A notification group shows one row, its newest thread's,
/// and the check and the row's menu act on every thread of it. Clicking a row opens the mail page; a swipe either way
/// does what Settings says (`SwipeList.tasks`).
struct TasksView: View {
    /// The inbox the profile switch picked, or nil for every inbox.
    let inboxId: String?
    let open: (String) -> Void
    @Environment(MailStore.self) private var store

    /// Shown when nothing is open.
    static let emptyWords = "Nothing to do."

    var body: some View {
        // Read again each minute, as Updates is: the day is the store's (the sample's moment in the sample mode) where
        // the person is.
        TimelineView(.everyMinute) { _ in
            TaskList(
                inboxId: inboxId, today: CalendarDay(store.now, in: .current), now: store.now,
                twelveHour: EventWords.usesTwelveHours(.current), open: open)
        }
    }
}

/// The Tasks tab's rows in their sections on one day, from the copy's notifications and Tasks lists (`TabRows`): an
/// empty section isn't shown.
struct TaskSections: Equatable {
    struct Part: Equatable, Identifiable {
        let section: TaskSection
        let rows: [TaskRow]
        var id: String { section.title }
    }

    let parts: [Part]

    init(_ lists: MailLists, inbox inboxId: String?, today: CalendarDay, now: Date) {
        let rows = TabRows(
            updates: CategoryList(lists, tab: .notifications, inbox: inboxId, now: now).threads,
            tasks: lists.tasks(inbox: inboxId, now: now), today: today
        ).tasks
        parts = TaskSection.allCases.compactMap { section in
            let held = rows.filter { $0.section == section }
            return held.isEmpty ? nil : Part(section: section, rows: held)
        }
    }

    /// Every row, in the order shown.
    var rows: [TaskRow] { parts.flatMap(\.rows) }
    var isEmpty: Bool { parts.isEmpty }
}

/// The tab's sections on one day.
private struct TaskList: View {
    let inboxId: String?
    let today: CalendarDay
    let now: Date
    let twelveHour: Bool
    let open: (String) -> Void
    @Environment(MailStore.self) private var store

    var body: some View {
        let sections = TaskSections(store.lists, inbox: inboxId, today: today, now: now)
        let items = TitledRows(sections.parts.map { (title: $0.section.title, rows: $0.rows) })
        ScrollView {
            // Lazy, as every list; one stack of titles and rows, so its kept place is a row (`keepsTopRow`).
            LazyVStack(alignment: .leading, spacing: 24) {
                TitledRowsContent(rows: items) { row in rowView(row) }
                if sections.isEmpty && store.hasLoadedFromDisk {
                    Text(verbatim: TasksView.emptyWords)
                        .font(Theme.sans(12))
                        .foregroundStyle(Theme.sectionTitle)
                        .frame(maxWidth: .infinity)
                        .padding(.top, 8)
                        .revealOnAppear()
                        .id(ListRowID.words("empty"))
                }
            }
            .scrollTargetLayout()
            .padding(Theme.page)
            .animation(Motion.move, value: sections.rows.map(\.threadIDs))
        }
        .scrollIndicators(.never)
        .revealsFirstScreen(hasRows: !items.items.isEmpty)
        // Back at the row that was at the top, coming back to the mail stack or from a mail (`ScrollPlaces`).
        .keepsTopRow(items.ids)
    }

    /// A row: its lead mail (`shown`) with its carrier's task words, what to do and when (`TaskRow.carrier`).
    private func rowView(_ row: TaskRow) -> some View {
        let inbox = store.lists.inbox(id: row.shown.inboxId)
        return HomeItem(
            thread: row.shown, inbox: inbox,
            words: TaskWords(
                row.carrier, inbox: store.lists.inbox(id: row.carrier.inboxId), today: today, twelveHour: twelveHour),
            group: row.isGroup ? row.threads : nil, check: TaskCheck(threadIDs: row.threadIDs)
        ) { openRow(row) }
        // A swipe either way (iPhone or trackpad) does what Settings says (`SwipeList.tasks`), to every thread of it.
        .swipes(.tasks, row.threads)
    }

    /// Opens a row's mail. A group's row opens its newest and marks every unread thread of it read, as one action, as
    /// Updates does.
    private func openRow(_ row: TaskRow) {
        let unread = row.isGroup ? row.threads.filter(\.unread).map(\.id) : []
        if !unread.isEmpty { Task { await store.markRead(opening: unread) } }
        open(row.shown.id)
    }
}
