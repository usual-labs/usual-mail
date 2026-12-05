import SwiftUI
import UsualMailKit

/// A task's check (the owner's words of 2026-12-05: "tasks need a check button"; the check is Done and archive): its own
/// small button at the Tasks row's right end, as Updates' seen tick is, so a click never opens the mail. Always shown,
/// a ring in the secondary grey that shows its tick under the pointer; a click marks every thread the row stands for done
/// (`ActionInput.done`, which archives in Gmail), as the person's own action, so the undo strip says it and takes it
/// back. The task leaves Tasks. The row keeps its room (`room`) and draws it over that room (`HomeItem`).
struct TaskCheck: View {
    /// The threads the row stands for: one, or a notification group's.
    let threadIDs: [String]
    /// What the check does instead of marking them done in place: on the mail page, the bar's way (`TaskLine`).
    var done: (() -> Void)? = nil
    @Environment(MailStore.self) private var store

    /// What the check says, as a tooltip and to VoiceOver.
    static let words = "Done"

    /// What shows when the server refuses the action on a row of several mails because one of them changed elsewhere
    /// (trashed, removed): plain words rather than the server's, which name an internal id (the last check of
    /// 2026-12-05); the copy is refreshed meanwhile.
    static func refusedWords(for action: ActionInput) -> String {
        action == .done
            ? "Couldn't archive: one of these mails changed. Try again."
            : "Couldn't change them: one of these mails changed. Try again."
    }

    /// What it does, to VoiceOver: for a row of more than one mail, how many it archives (the narrow review of
    /// 2026-12-05).
    static func hint(count: Int) -> String {
        count > 1 ? "Archives these \(count) mails and takes them off Tasks." : "Archives it and takes it off Tasks."
    }

    var body: some View {
        Button {
            if let done {
                done()
            } else {
                Task {
                    if threadIDs.count > 1 {
                        await store.perform(.done, on: threadIDs, refusedWords: Self.refusedWords(for: .done))
                    } else {
                        await store.perform(.done, on: threadIDs)
                    }
                }
            }
        } label: {
            TaskCheckLabel()
        }
        .buttonStyle(PlainControlStyle())
        .tooltip(Self.words, edge: .leading)
        .accessibilityLabel(Self.words)
        .accessibilityHint(Self.hint(count: threadIDs.count))
    }

    /// The room the check takes at the row's right end, as the seen tick's (`SeenTick.side`).
    static var room: some View { SeenTick.room }
}

/// The ring, its tick showing under the pointer.
private struct TaskCheckLabel: View {
    @Environment(\.isControlHovered) private var hovered

    var body: some View {
        ZStack {
            (hovered ? Icon.seen : Icon.unseen).view(size: SeenTick.ring, tint: hovered ? Theme.ink : Theme.secondary)
                .id(hovered)
                .transition(.blurReveal)
        }
        .frame(width: SeenTick.side, height: SeenTick.side)
        .contentShape(Circle())
        .animation(Motion.reveal, value: hovered)
    }
}

/// A task's words on the Tasks tab's rows (`RowWords`): what to do and when, over who and what about. The action is a
/// model's or the person's short line; without one, the summary, else the subject. When is the due date as the mail
/// states it, said against the person's `today` in the Updates rows' words ("today, 14:30", "tomorrow", "Thu",
/// "Thu 19 Nov"; an appointment's window "09:40–10:10"), joined with " · ". Under it Home's line ("Sender - summary"), or
/// "Sender - subject" when the summary is already the title. Plain text from a model, only ever shown as text.
struct TaskWords: Equatable, RowWords {
    let title: String
    let subtitle: String

    init(_ thread: MailThread, inbox: Inbox?, today: CalendarDay, twelveHour: Bool) {
        let action = HomeWords.oneLine(thread.task?.action ?? "")
        let summary = HomeWords.oneLine(thread.summary ?? "")
        let subject = thread.subject.isEmpty ? "(no subject)" : HomeWords.oneLine(thread.subject)
        let what = !action.isEmpty ? action : !summary.isEmpty ? summary : subject
        let when = thread.task?.due.flatMap { due in
            EventWords.when(
                NotificationEvent.When(date: due.date, time: due.time, endTime: due.endTime), today: today,
                twelveHour: twelveHour)
        }
        title = when.map { "\(what) · \($0)" } ?? what
        if action.isEmpty, !summary.isEmpty {
            // The summary is the title already: the subject under it, with the sender when known.
            subtitle = HomeWords.shownSender(of: thread, inbox: inbox).name.map { "\($0) - \(subject)" } ?? subject
        } else {
            subtitle = HomeWords.line(for: thread, inbox: inbox)
        }
    }
}
