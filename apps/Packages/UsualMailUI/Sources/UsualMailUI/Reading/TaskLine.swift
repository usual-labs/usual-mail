import SwiftUI
import UsualMailKit

/// The window's way to act on the open mail as the bar's buttons do: back to the list, then the action with its undo
/// strip (the window's own `act`), on the open mail or the threads it stands for (its notification group's). A struct
/// rather than a bare closure in the environment, which would redraw what reads it on every update.
struct OpenMailAction {
    let perform: (ActionInput, [String]) -> Void

    func callAsFunction(_ action: ActionInput, on threadIDs: [String]) {
        perform(action, threadIDs)
    }
}

extension EnvironmentValues {
    /// Nil outside a window.
    @Entry var actOnOpenMail: OpenMailAction? = nil
}

/// The open mail's task on the mail page (2026-12-05, docs/contract.md "Tasks"): the task mark, what to do and when
/// (`TaskWords`), and its check at the right end, which goes back to the list with the undo strip as the bar's buttons
/// do. In a white box like the summary's, above it. Only while the mail is in a Tasks row (`TaskRowIndex`): a task in
/// its group open on the person's date and the mail in a live list, so not a done mail opened from search, whose check
/// would do nothing, nor a snoozed one while it waits (the final review of 2026-12-05). The words are the row's
/// carrier's (`TaskRow.carrier`, its latest arrival with an open task), and the check marks every thread of the row
/// done as the Tasks row's does, so the older mail of a moved appointment doesn't stay behind as a row of its own; Undo
/// puts them all back.
struct TaskLine: View {
    let thread: MailThread
    let inbox: Inbox?
    @Environment(MailStore.self) private var store
    @Environment(\.actOnOpenMail) private var act
    @Environment(\.taskRows) private var taskRows

    var body: some View {
        let today = CalendarDay(store.now, in: .current)
        if let row = taskRows.row(of: thread.id) {
            let words = TaskWords(
                row.carrier, inbox: store.lists.inbox(id: row.carrier.inboxId) ?? inbox, today: today,
                twelveHour: EventWords.usesTwelveHours(.current))
            HStack(spacing: 8) {
                Icon.tasks.view(size: 16, tint: Theme.secondary)
                Text(verbatim: words.title)
                    .font(Theme.sans(12))
                    .foregroundStyle(Theme.ink)
                    // No text selection beside a button (known-issues.md: it can take the button's taps on the iPhone).
                    .frame(maxWidth: .infinity, alignment: .leading)
                TaskCheck(threadIDs: row.threadIDs, done: act.map { act in { act(.done, on: row.threadIDs) } })
            }
            .padding(.leading, 8)
            .padding(.trailing, 2)
            .padding(.vertical, 2)
            .background(.white, in: RoundedRectangle(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(Theme.hairline, lineWidth: 1))
            .accessibilityElement(children: .contain)
        }
    }
}
