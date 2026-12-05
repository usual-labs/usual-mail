import SwiftUI
import UsualMailKit

/// The window's way to act on the open mail as the bar's buttons do: back to the list, then the action with its undo
/// strip (the window's own `act`). A struct rather than a bare closure in the environment, which would redraw what reads
/// it on every update.
struct OpenMailAction {
    let perform: (ActionInput, String) -> Void

    func callAsFunction(_ action: ActionInput, on threadID: String) {
        perform(action, threadID)
    }
}

extension EnvironmentValues {
    /// Nil outside a window.
    @Entry var actOnOpenMail: OpenMailAction? = nil
}

/// The open mail's task on the mail page (2026-12-05, docs/contract.md "Tasks"): the task mark, what to do and when
/// (`TaskWords`), and its check at the right end, which marks it done as the bar's Archive does (back to the list, the
/// undo strip). In a white box like the summary's, above it; only while the task is open on the person's date.
struct TaskLine: View {
    let thread: MailThread
    let inbox: Inbox?
    @Environment(MailStore.self) private var store
    @Environment(\.actOnOpenMail) private var act

    var body: some View {
        let today = CalendarDay(store.now, in: .current)
        if let task = thread.task, TaskRules.isOpen(task, today: today) {
            let words = TaskWords(thread, inbox: inbox, today: today, twelveHour: EventWords.usesTwelveHours(.current))
            HStack(spacing: 8) {
                Icon.tasks.view(size: 16, tint: Theme.secondary)
                Text(verbatim: words.title)
                    .font(Theme.sans(12))
                    .foregroundStyle(Theme.ink)
                    // No text selection beside a button (known-issues.md: it can take the button's taps on the iPhone).
                    .frame(maxWidth: .infinity, alignment: .leading)
                TaskCheck(threadIDs: [thread.id], done: act.map { act in { act(.done, on: thread.id) } })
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
