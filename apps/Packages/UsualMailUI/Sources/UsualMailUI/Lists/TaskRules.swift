import Foundation
import SwiftUI
import UsualMailKit

/// The Tasks tab's sections, in order (core's `TASK_SECTIONS` and `TASK_SECTION_NAMES`).
enum TaskSection: Int, CaseIterable, Hashable, Sendable {
    case overdue, today, tomorrow, thisWeek, later, noDate

    var title: String {
        switch self {
        case .overdue: "Overdue"
        case .today: "Today"
        case .tomorrow: "Tomorrow"
        case .thisWeek: "This week"
        case .later: "Later"
        case .noDate: "No date"
        }
    }
}

/// The rules for tasks on the person's own date (core's `taskOpen`, `taskSection`, `takenByTasks` and `compareTasks`;
/// docs/contract.md, "Tasks"): the server's lists don't change at midnight, so each app works out with its own clock
/// which tasks are open and in which section they show, re-sorting each minute.
enum TaskRules {
    /// The lists a thread with an open task leaves for Tasks, so it shows once (core's `TASKS_TAKE_FROM`):
    /// notifications. A person's mail with a task stays in Home with a task mark; adding `.conversation` here, and in
    /// core, would take it out of Home too.
    static let takeFrom: Set<UsualMailKit.Category> = [.notification]

    /// The day a task is due, read as written; nil without a date or when it isn't a real "YYYY-MM-DD".
    static func day(of task: MailTask) -> CalendarDay? {
        task.due.flatMap { CalendarDay($0.date) }
    }

    /// Whether a task is open on `today`: every task is, except an appointment whose day has passed, which leaves Tasks
    /// by itself and is back in Updates at its arrival time. A to-do or a request past its date stays open: Overdue,
    /// until checked.
    static func isOpen(_ task: MailTask, today: CalendarDay) -> Bool {
        guard task.kind == .appointment, let day = day(of: task) else { return true }
        return day >= today
    }

    /// The section a task shows in on `today`; nil when it isn't open.
    static func section(_ task: MailTask, today: CalendarDay) -> TaskSection? {
        guard isOpen(task, today: today) else { return nil }
        guard let day = day(of: task) else { return .noDate }
        switch day.days(from: today) {
        case ..<0: return .overdue
        case 0: return .today
        case 1: return .tomorrow
        case 2...6: return .thisWeek
        default: return .later
        }
    }

    /// Whether Tasks takes `thread` out of its own list on `today`: its category is one Tasks takes from and its task
    /// is open. `takeFrom` is only ever another set in tests.
    static func isTaken(
        _ thread: MailThread, today: CalendarDay, takeFrom: Set<UsualMailKit.Category> = takeFrom
    ) -> Bool {
        guard let task = thread.task else { return false }
        return takeFrom.contains(thread.category) && isOpen(task, today: today)
    }

    /// `threads` without what Tasks takes on `today`, on a server with Tasks (`tasks`); all of them on an older one.
    /// Home's list goes through it (the final review of 2026-12-05), so adding `.conversation` to `takeFrom`, and to
    /// core's `TASKS_TAKE_FROM`, really takes a person's mail with an open task out of Home.
    static func leavingTaken(
        _ threads: [MailThread], today: CalendarDay, tasks: Bool, takeFrom: Set<UsualMailKit.Category> = takeFrom
    ) -> [MailThread] {
        tasks ? threads.filter { !isTaken($0, today: today, takeFrom: takeFrom) } : threads
    }

    /// What a mail's menus offer about Tasks on a server with Tasks.
    enum Choice: Equatable {
        /// "Add to Tasks".
        case add
        /// "Not a task".
        case notTask
    }

    /// "Add to Tasks" for a mail without a task, "Not a task" for one whose task is open on `today`; nothing for a
    /// screened mail, which never has one (the line would show, then vanish), nor for a task that closed by itself, a
    /// past appointment, where neither would change what shows (the final review of 2026-12-05).
    static func choice(for thread: MailThread, today: CalendarDay) -> Choice? {
        guard !thread.screened else { return nil }
        guard let task = thread.task else { return .add }
        return isOpen(task, today: today) ? .notTask : nil
    }

    /// The threads an action on the open mail acts on (the last check of 2026-12-05): "Not a task" on every thread of
    /// the Tasks row the mail is in (`index`), as its check does, so a group's older mail doesn't stay behind with the
    /// task; anything else on the mail alone. Archive always acts on the open mail alone: a mail found by search or
    /// pinned is archived without its group's others (docs/contract.md); only the task's check, which says how many it
    /// archives, archives the row.
    static func together(_ action: ActionInput, on threadID: String, index: TaskRowIndex) -> [String] {
        guard action == .notTask, let row = index.row(of: threadID) else { return [threadID] }
        return row.threadIDs
    }

    /// What a mail's menus offer about Tasks, on a row and on the mail page alike (the last check of 2026-12-05): "Not a
    /// task" for a mail in a Tasks row (`index`), acting on the row's threads (`together`); else as `choice` says, so a
    /// snoozed mail or a done one search found whose own task is open still offers "Not a task", on itself, and a wrong
    /// task can always be dismissed. Nothing without Tasks.
    static func menuChoice(for thread: MailThread, index: TaskRowIndex, today: CalendarDay, tasks: Bool) -> Choice? {
        guard tasks else { return nil }
        return index.row(of: thread.id) != nil ? .notTask : choice(for: thread, today: today)
    }

    /// The order within a section: by date, then time (none first, as all day), then latest arrival first, then id;
    /// with no date, latest arrival first (`NotificationRow.newest`: a snoozed task that came back is new again, as in
    /// Home and core's `compareTasks`).
    static func comesFirst(_ lhs: MailThread, _ rhs: MailThread) -> Bool {
        let (left, right) = (lhs.task.flatMap(day(of:)), rhs.task.flatMap(day(of:)))
        switch (left, right) {
        case (let left?, let right?):
            if left != right { return left < right }
            let (leftTime, rightTime) = (lhs.task?.due?.time ?? "", rhs.task?.due?.time ?? "")
            if leftTime != rightTime { return leftTime < rightTime }
        case (.some, nil): return true
        case (nil, .some): return false
        case (nil, nil): break
        }
        return NotificationRow.newest(lhs, rhs)
    }
}

/// One row of the Tasks tab: a notification group's threads, latest arrival first, or one thread. It shows its first
/// thread (`shown`: the mail it opens, its picture, its mark); its task line, due date and section are its carrier's,
/// the latest arrival with an open task (core's `TabRow.carrier`, the group rule of 29b37f6).
struct TaskRow: Equatable, Identifiable {
    /// Latest arrival first (`MailThread.arrival`); never empty.
    let threads: [MailThread]
    /// The group's, so a row stays the same row as its threads come and go; a thread's own without a group.
    let id: String
    /// The carrier's.
    let section: TaskSection
    /// The thread whose task the row shows and is placed by: `shown`, unless an older thread of a group arrived again (a
    /// snoozed thread came back) or `shown` has no open task.
    let carrier: MailThread

    var shown: MailThread { threads[0] }
    var isGroup: Bool { threads.count > 1 }
    var threadIDs: [String] { threads.map(\.id) }
}

/// The Updates and Tasks tabs from the copy's two lists on the person's `today` (core's `tabRows`): `updates`, the
/// notifications list the Updates tab shows (notifications and codes), and `tasks`, the Tasks list. Notifications of one
/// group make one row. Since the group rule of 29b37f6 a row is a Tasks row when any of its threads has an open task
/// (a snoozed older thread that came back hid the newest's task before), its words, section and place its carrier's,
/// the latest arrival with an open task; it leaves Updates when one of its threads is taken by Tasks
/// (`TaskRules.isTaken`), and is an Updates row otherwise. The server gives a group's AI task to its newest thread only,
/// so a move or a cancellation that joined an appointment's group replaces or ends its older task there. A thread of
/// another category with an open task (a conversation, a code a person added) is a Tasks row and stays in its own list
/// too. A thread in both lists counts once.
struct TabRows: Equatable {
    /// Latest arrival first.
    let updates: [NotificationRow]
    /// By section, then `TaskRules.comesFirst` on their carriers.
    let tasks: [TaskRow]

    init(updates: [MailThread], tasks: [MailThread], today: CalendarDay) {
        var order: [String] = []
        var groups: [String: [MailThread]] = [:]
        var held = Set<String>()
        for thread in updates + tasks where held.insert(thread.id).inserted {
            let key = NotificationRow.key(of: thread)
            if groups[key] == nil { order.append(key) }
            groups[key, default: []].append(thread)
        }
        let listed = Set(updates.map(\.id))
        var updateRows: [NotificationRow] = []
        var taskRows: [TaskRow] = []
        for key in order {
            let threads = (groups[key] ?? []).sorted(by: NotificationRow.newest)
            guard !threads.isEmpty else { continue }
            // The latest arrival with an open task carries the row's task.
            if let carrier = threads.first(where: { $0.task.map { TaskRules.isOpen($0, today: today) } ?? false }),
                let section = carrier.task.flatMap({ TaskRules.section($0, today: today) })
            {
                taskRows.append(TaskRow(threads: threads, id: key, section: section, carrier: carrier))
            }
            let takenAway = threads.contains { TaskRules.isTaken($0, today: today) }
            let inUpdates = threads.filter { listed.contains($0.id) }
            if !takenAway, !inUpdates.isEmpty { updateRows.append(NotificationRow(threads: inUpdates, id: key)) }
        }
        self.updates = updateRows.sorted { NotificationRow.newest($0.shown, $1.shown) }
        self.tasks = taskRows.sorted {
            $0.section != $1.section
                ? $0.section.rawValue < $1.section.rawValue : TaskRules.comesFirst($0.carrier, $1.carrier)
        }
    }
}

/// Which threads are in a Tasks row now, each with its row (`TabRows`, across every inbox): what shows a task as one,
/// so every task control follows the row (the narrow review of 2026-12-05): a row's mark (`HomeItem`), the mail page's
/// line and check (`TaskLine`), its menus and its Archive (`TaskRules.pageChoice`, `together`). A thread in no live
/// list (done, snoozed and waiting, screened) is in none; a notification without a task of its own is in its group's.
/// Empty on a server without Tasks, so nothing of a task stays once its tab is gone.
struct TaskRowIndex: Equatable {
    private var rows: [String: TaskRow] = [:]
    /// Which build this is: two indexes are the same when they are the same build, so comparing them as SwiftUI does
    /// with an environment value costs nothing (a new build is made only when what it is built from changed).
    private var build = 0
    @MainActor private static var builds = 0

    init() {}

    @MainActor
    init(_ lists: MailLists, today: CalendarDay, now: Date, tasks: Bool) {
        Self.builds += 1
        build = Self.builds
        guard tasks else { return }
        let updates = CategoryList(lists, tab: .notifications, inbox: nil, now: now).threads
        for row in TabRows(updates: updates, tasks: lists.tasks(inbox: nil, now: now), today: today).tasks {
            for id in row.threadIDs { rows[id] = row }
        }
    }

    /// The row `threadID` is in, if any.
    func row(of threadID: String) -> TaskRow? { rows[threadID] }

    static func == (lhs: TaskRowIndex, rhs: TaskRowIndex) -> Bool { lhs.build == rhs.build }

    /// Keeps the index until the copy's lists (`MailStore.listsRevision`), the server's word on Tasks or the person's
    /// day change: one build per change, shared by the window's views and its actions (the last check of 2026-12-05:
    /// about 19 ms a build in Debug with 5,026 threads, when it was built on every redraw and in each menu).
    @MainActor
    final class Cache {
        private struct Key: Equatable {
            let revision: Int
            let today: CalendarDay
            let tasks: Bool
        }

        private var key: Key?
        private var kept = TaskRowIndex()
        /// How many times it built one: for tests.
        private(set) var builds = 0

        func index(of store: MailStore, today: CalendarDay) -> TaskRowIndex {
            let key = Key(revision: store.listsRevision, today: today, tasks: store.hasTasks)
            if key != self.key {
                kept = TaskRowIndex(store.lists, today: today, now: store.now, tasks: store.hasTasks)
                self.key = key
                builds += 1
            }
            return kept
        }
    }
}

extension EnvironmentValues {
    /// Given by the window (`TaskRowIndexing`) for everything in it.
    @Entry var taskRows = TaskRowIndex()
}

/// Gives a window's views the Tasks row index from its cache, on the person's day: checked each minute, so marks, lines
/// and menus move on at midnight with the lists (the last check of 2026-12-05).
struct TaskRowIndexing: ViewModifier {
    let cache: TaskRowIndex.Cache
    @Environment(MailStore.self) private var store
    @State private var day: CalendarDay?

    func body(content: Content) -> some View {
        let today = day ?? CalendarDay(store.now, in: .current)
        content
            .environment(\.taskRows, cache.index(of: store, today: today))
            .task {
                while !Task.isCancelled {
                    let now = CalendarDay(store.now, in: .current)
                    if now != day { day = now }
                    try? await Task.sleep(for: .seconds(60))
                }
            }
    }
}
