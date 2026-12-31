import SwiftUI
import UsualMailDesign
import UsualMailKit

/// The composer's foot: the AI's answer (`DraftButton`) and saying it aloud, files, when it goes out, throwing it away,
/// whether it is saved, and on the Mac, Send (the iPhone's is in its band, over the keyboard's reach).
struct ComposeFoot: View {
    let model: ComposeModel
    let send: (Date?) -> Void
    /// Nil in a reply session, where a mail is left by going on.
    let discard: (() -> Void)?
    /// Opens the card that listens (`SpeakCard`).
    let speak: () -> Void
    /// Before the AI writes.
    let startsDraft: () -> Void

    #if os(iOS)
        static let height: CGFloat = 60
    #else
        static let height: CGFloat = 48
    #endif

    var body: some View {
        HStack(spacing: 8) {
            DraftButton(model: model, starts: startsDraft)
            if model.canDraft {
                Button(action: speak) { FootIcon(icon: .microphone) }
                    .buttonStyle(PlainControlStyle())
                    .tooltip(SpeakWords.answer, edge: .top)
                    .accessibilityLabel(SpeakWords.answer)
                    .accessibilityHint("The AI writes it from what you say.")
            }
            AttachButton(model: model)
            #if os(iOS)
                SendLaterButton(model: model, send: send)
            #endif
            if let discard {
                Button(action: discard) {
                    FootIcon(icon: .remove)
                }
                .buttonStyle(PlainControlStyle())
                .tooltip("Throw away", edge: .top)
                .accessibilityLabel("Throw away")
            }
            Spacer(minLength: 8)
            SavedWords(model: model)
            #if os(macOS)
                SendLaterButton(model: model, send: send)
                SendButton(model: model) { send(nil) }
            #endif
        }
        .barTextSize()
        .frame(height: Self.height)
        .disabled(model.phase != .writing)
    }
}

/// A round button of the composer: 32 points on the Mac, 40 for a finger, white as the page's own buttons.
struct FootIcon: View {
    let icon: Icon
    @Environment(\.isControlHovered) private var hovered

    #if os(iOS)
        static let side: CGFloat = 40
        static let size: CGFloat = 20
    #else
        static let side: CGFloat = 32
        static let size: CGFloat = 16
    #endif

    var body: some View {
        icon.view(size: Self.size)
            .frame(width: Self.side, height: Self.side)
            .paper(in: Circle(), hovered: hovered)
            .contentShape(Circle().inset(by: -4))
    }
}

/// Send, dark and filled: the one thing the composer is there for. ⌘Return too.
struct SendButton: View {
    let model: ComposeModel
    let send: () -> Void

    var body: some View {
        let busy = model.phase == .sending
        Button(action: send) {
            DarkButtonLabel(title: "Send", onPage: true, busy: busy, enabled: model.canSend || busy)
        }
        .buttonStyle(PlainControlStyle())
        .disabled(!model.canSend)
        .keyboardShortcut(.return, modifiers: .command)
        .tooltip("Send (⌘⏎)", edge: .top)
    }
}

/// The clock: the times a mail may go out instead of now, and one of the person's choosing.
struct SendLaterButton: View {
    let model: ComposeModel
    let send: (Date?) -> Void
    @State private var choosing = false
    @State private var time = Date()
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        // Its times are worked out afresh every minute, as the snooze menu's are.
        TimelineView(.everyMinute) { context in
            Menu {
                let choices = SendTime.choices(
                    now: context.date, planned: model.wasPlanned, twelveHour: EventWords.usesTwelveHours(.current))
                ForEach(choices) { choice in
                    Button(choice.title) { send(choice.at) }
                }
                Divider()
                Button("Choose a time…") {
                    time = SendTime.start(now: Date())
                    choosing = true
                }
            } label: {
                FootIcon(icon: .sendLater)
            }
            .menuOrder(.fixed)
            .menuStyle(.button)
            .buttonStyle(PlainControlStyle())
            .menuIndicator(.hidden)
            .fixedSize()
        }
        .disabled(!model.canSend)
        .opacity(model.canSend ? 1 : 0.4)
        .tooltip("Send later", edge: .top)
        .accessibilityLabel("Send later")
        #if os(iOS)
            .sheet(isPresented: $choosing) {
                SendTimePicker(time: $time) { send(time) }
                .presentationDetents([textSize.isAccessibilitySize ? .large : .height(540)])
                .presentationBackground(Theme.sheet)
            }
        #else
            .popover(isPresented: $choosing, arrowEdge: .top) {
                SendTimePicker(time: $time) { send(time) }
                .presentedTextSize()
            }
        #endif
    }
}

/// A day and a time of the person's own, and what choosing it does.
struct SendTimePicker: View {
    @Binding var time: Date
    let send: () -> Void
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        let now = Date()
        VStack(alignment: .leading, spacing: 16) {
            field(now...now.addingTimeInterval(SendTime.furthest))
            Button {
                dismiss()
                send()
            } label: {
                DarkButtonLabel(title: "Send \(SendWords.day(time, now: now))", onPage: true)
            }
            .buttonStyle(PlainControlStyle())
            .keyboardShortcut(.defaultAction)
        }
        .padding(16)
    }

    /// A calendar and a clock. The Mac's keep their size whatever the text's: with large text, a field that has it.
    @ViewBuilder private func field(_ range: ClosedRange<Date>) -> some View {
        let title = "When it goes out"
        #if os(macOS)
            if textSize >= .xxxLarge {
                DateField(title: title, date: $time, elements: [.yearMonthDay, .hourMinute], range: range)
            } else {
                calendar(title, range)
            }
        #else
            calendar(title, range)
        #endif
    }

    private func calendar(_ title: String, _ range: ClosedRange<Date>) -> some View {
        DatePicker(title, selection: $time, in: range, displayedComponents: [.date, .hourAndMinute])
            .datePickerStyle(.graphical)
            .labelsHidden()
    }
}

/// Whether the server has what is written: "Saving…", "Saved", or why not, in red, with another try.
private struct SavedWords: View {
    let model: ComposeModel

    var body: some View {
        HStack(spacing: 6) {
            switch model.saved {
            case .nothing:
                EmptyView()
            case .saving:
                words("Saving…")
            case .saved:
                words("Saved")
            case .failed(let why):
                Text(verbatim: "Not saved. \(why)")
                    .sans(ComposeType.note)
                    .foregroundStyle(UsualColor.danger)
                    .lineLimit(2)
                    .multilineTextAlignment(.trailing)
                    .help(why)
                SettingsView.link("Try again", size: ComposeType.note) { Task { await model.save(anyway: true) } }
            }
        }
        .animation(Motion.leave, value: model.saved)
        .accessibilityElement(children: .combine)
    }

    private func words(_ text: String) -> some View {
        Text(verbatim: text)
            .sans(ComposeType.note)
            .foregroundStyle(Theme.time)
            .transition(.opacity)
    }
}
