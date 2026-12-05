import Foundation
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

    /// Whether a thread's task shows as one, as the task mark on its row: open on `today`, and the thread in a live list
    /// at `now`, so not done (a mail search found), trashed, screened, or snoozed and waiting (the final review of
    /// 2026-12-05).
    static func isLive(_ thread: MailThread, today: CalendarDay, now: Date) -> Bool {
        guard let task = thread.task, isOpen(task, today: today) else { return false }
        return !thread.done && !thread.trashed && !thread.screened && !thread.isWaiting(at: now)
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

    /// The Tasks row `thread` is in on `today` at `now`, across every inbox (`TabRows`): its own, or its notification
    /// group's. Nil when it is in none: no open task, done, snoozed and waiting, screened, or its group's latest arrival
    /// has no open task. What the mail page's task line shows and checks (`TaskLine`).
    static func row(of thread: MailThread, in lists: MailLists, today: CalendarDay, now: Date) -> TaskRow? {
        let updates = CategoryList(lists, tab: .notifications, inbox: nil, now: now).threads
        let rows = TabRows(updates: updates, tasks: lists.tasks(inbox: nil, now: now), today: today)
        return rows.tasks.first { $0.threadIDs.contains(thread.id) }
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

/// One row of the Tasks tab: a notification group's threads, latest arrival first, or one thread; its section and words
/// those of the first, the thread it shows.
struct TaskRow: Equatable, Identifiable {
    /// Latest arrival first (`MailThread.arrival`); never empty.
    let threads: [MailThread]
    /// The group's, so a row stays the same row as its threads come and go; a thread's own without a group.
    let id: String
    let section: TaskSection

    var shown: MailThread { threads[0] }
    var isGroup: Bool { threads.count > 1 }
    var threadIDs: [String] { threads.map(\.id) }
}

/// The Updates and Tasks tabs from the copy's two lists on the person's `today` (core's `tabRows`): `updates`, the
/// notifications list the Updates tab shows (notifications and codes), and `tasks`, the Tasks list. Notifications of one
/// group make one row, and the group's newest thread decides where the row goes: to Tasks when it has an open task, and
/// out of Updates when its category is one Tasks takes from, so a move or a cancellation that joined an appointment's
/// group replaces its older task. A thread of another category with an open task (a conversation, a code a person
/// added) is a Tasks row and stays in its own list too. A thread in both lists counts once.
struct TabRows: Equatable {
    /// Latest arrival first.
    let updates: [NotificationRow]
    /// By section, then `TaskRules.comesFirst`.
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
            guard let shown = threads.first else { continue }
            let section = shown.task.flatMap { TaskRules.section($0, today: today) }
            if let section { taskRows.append(TaskRow(threads: threads, id: key, section: section)) }
            let takenAway = section != nil && TaskRules.takeFrom.contains(shown.category)
            let inUpdates = threads.filter { listed.contains($0.id) }
            if !takenAway, !inUpdates.isEmpty { updateRows.append(NotificationRow(threads: inUpdates, id: key)) }
        }
        self.updates = updateRows.sorted { NotificationRow.newest($0.shown, $1.shown) }
        self.tasks = taskRows.sorted {
            $0.section != $1.section
                ? $0.section.rawValue < $1.section.rawValue : TaskRules.comesFirst($0.shown, $1.shown)
        }
    }
}
