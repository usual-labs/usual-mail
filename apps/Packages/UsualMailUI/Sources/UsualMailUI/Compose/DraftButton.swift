import SwiftUI
import UsualMailDesign
import UsualMailKit

/// Draft, in the composer's foot where the server's AI writes answers (docs/contract-drafting.md): one of its own on the
/// empty page, or the person's words written out (`ComposeModel.draftAnswer`). While it writes, Stop.
struct DraftButton: View {
    let model: ComposeModel
    /// Before it starts: the iPhone's keyboard goes down, so the answer can be read as it comes.
    let starts: () -> Void

    var body: some View {
        if model.canDraft {
            let writing = model.drafting.isWriting
            Button {
                if writing { return model.stopDrafting() }
                starts()
                model.draftAnswer()
            } label: {
                DraftButtonLabel(writing: writing)
            }
            .buttonStyle(PlainControlStyle())
            .keyboardShortcut("d", modifiers: .command)
            .tooltip(writing ? "Stop writing (⌘D)" : "\(DraftedWords.explained(model)) (⌘D)", edge: .top)
            .accessibilityLabel(writing ? "Stop writing" : "Draft")
            .accessibilityHint(writing ? "" : DraftedWords.explained(model))
        }
    }
}

/// Its icon and word on a white capsule, as tall as the foot's icons; as wide while it says Stop.
private struct DraftButtonLabel: View {
    let writing: Bool
    @Environment(\.isControlHovered) private var hovered

    var body: some View {
        HStack(spacing: 5) {
            ZStack {
                if writing {
                    ProgressView().controlSize(.mini).transition(.opacity)
                } else {
                    Icon.draft.view(size: FootIcon.size).transition(.opacity)
                }
            }
            .grownFrame(width: FootIcon.size, height: FootIcon.size)
            ZStack(alignment: .leading) {
                Text(verbatim: "Draft").opacity(writing ? 0 : 1)
                Text(verbatim: "Stop").opacity(writing ? 1 : 0)
            }
            .sans(PaperButtonLabel.text)
            .foregroundStyle(Theme.ink)
            .fixedSize()
        }
        .padding(.leading, 10)
        .padding(.trailing, 12)
        .frame(height: FootIcon.side)
        .paper(in: Capsule(), hovered: hovered)
        .contentShape(Capsule())
        .animation(Motion.leave, value: writing)
    }
}

/// Under the words the AI wrote: the places it left open, what it decided for the person, the other answers it would
/// write, and what it wrote from, with the way back. An answer that came while the person was typing waits here. And
/// while it writes from what the person said, that it does.
struct DraftedNote: View {
    let model: ComposeModel
    /// Puts the cursor on a place left open.
    let fill: (String) -> Void

    /// More open places than this are one line.
    static let mostGaps = 3

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if model.isWritingOut {
                line(DraftedWords.writingOut, link: nil) {}
                    .padding(.vertical, 8)
                    .transition(.blurReveal)
            } else if model.drafting.ready != nil {
                line(DraftedWords.ready, link: "Use it", action: model.useReadyAnswer)
                    .transition(.blurReveal)
            } else if let answer = model.drafting.answer, !model.body.isEmpty {
                note(answer)
                    // Another is on its way in its place.
                    .opacity(model.drafting.isWriting ? 0.4 : 1)
                    .disabled(model.drafting.isWriting)
                    .transition(.blurReveal)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .animation(Motion.move, value: model.drafting)
        .animation(Motion.move, value: model.isAsDrafted)
    }

    private func note(_ answer: Drafting.Answer) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            let gaps = model.openGaps
            VStack(alignment: .leading, spacing: 5) {
                ForEach(gaps.prefix(gaps.count > Self.mostGaps ? 1 : Self.mostGaps), id: \.self) { gap in
                    Button {
                        fill(gap)
                    } label: {
                        point(
                            .write, gaps.count > Self.mostGaps ? DraftedWords.fill(gaps.count) : DraftedWords.fill(gap)
                        )
                        .underline()
                        .contentShape(Rectangle().inset(by: -4))
                    }
                    .buttonStyle(PlainControlStyle())
                    .accessibilityHint("Selects it in your answer.")
                }
                ForEach(answer.check, id: \.self) { point(.alert, $0) }
            }
            if model.isAsDrafted, !answer.instead.isEmpty {
                FlowLayout {
                    ForEach(answer.instead, id: \.self) { wish in
                        Button {
                            model.draftAnswer(instead: wish)
                        } label: {
                            InsteadLabel(title: wish)
                        }
                        .buttonStyle(PlainControlStyle())
                        .accessibilityHint("Writes this answer instead.")
                    }
                }
            }
            line(DraftedWords.source(answer), link: model.canUndoDraft ? "Undo" : nil, action: model.undoDraft)
        }
        .padding(.vertical, 8)
    }

    private func point(_ icon: Icon, _ words: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            icon.view(size: 13, tint: Theme.secondary)
                .alignmentGuide(.firstTextBaseline) { $0[.bottom] - 2 }
            Text(verbatim: words)
                .sans(ComposeType.field)
                .foregroundStyle(Theme.ink)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func line(_ words: String, link: String?, action: @escaping () -> Void) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(verbatim: words)
                .sans(ComposeType.note)
                .foregroundStyle(Theme.secondary)
                .fixedSize(horizontal: false, vertical: true)
            if let link { SettingsView.link(link, size: ComposeType.note, action: action) }
        }
    }
}

/// Another answer the AI would write, in a white capsule.
private struct InsteadLabel: View {
    let title: String
    @Grown private var height = InsteadLabel.height
    @Environment(\.isControlHovered) private var hovered

    #if os(iOS)
        static let height: CGFloat = 34
    #else
        static let height: CGFloat = 26
    #endif

    var body: some View {
        Text(verbatim: title)
            .sans(ComposeType.field)
            .foregroundStyle(Theme.ink)
            .lines(1)
            .padding(.horizontal, 11)
            .padding(.vertical, 4)
            .grownFrame(minHeight: Self.height)
            .paper(in: RoundedRectangle(cornerRadius: height / 2), hovered: hovered)
            .contentShape(RoundedRectangle(cornerRadius: height / 2))
    }
}

/// The words about an answer the AI wrote.
enum DraftedWords {
    static let ready = "The answer you asked for is ready."
    static let writingOut = "Writing your answer from what you said…"

    /// What Draft does now: on the empty page, with the person's words, and with its own.
    @MainActor
    static func explained(_ model: ComposeModel) -> String {
        if model.isAsDrafted { return "Writes another answer" }
        return model.body.isEmpty ? "Writes an answer for you" : "Writes your words out as an answer"
    }

    /// What it was written from. The AI reads mails the person sent for how they write.
    static func source(_ answer: Drafting.Answer) -> String {
        let sent: String? =
            switch answer.sentRead {
            case 0: nil
            case 1: "one you sent"
            default: "\(answer.sentRead) you sent"
            }
        let read = [answer.spoken ? "what you said" : nil, "this mail", sent].compactMap(\.self)
        return "Drafted from \(list(read)). Read it before you send it."
    }

    private static func list(_ words: [String]) -> String {
        words.formatted(.list(type: .and).locale(Locale(identifier: "en_GB")))
    }

    /// What VoiceOver says when the AI has written.
    static func news(from old: Drafting, to new: Drafting) -> String? {
        if new.ready != nil, new.ready != old.ready { return ready }
        guard let answer = new.answer, old.isWriting, !new.isWriting, answer != old.answer else { return nil }
        return "Your answer is written. \(source(answer))"
    }

    static func fill(_ gap: String) -> String { "Fill in \(gap)" }
    static func fill(_ count: Int) -> String { "Fill in the \(count) places in brackets" }

    /// The question before a mail goes out with places still open.
    static func stillOpen(_ gaps: [String]) -> String {
        gaps.count == 1 ? "\(gaps[0]) isn't filled in" : "\(gaps.count) places aren't filled in"
    }

    static func stillOpenDetail(_ gaps: [String]) -> String {
        gaps.count == 1
            ? "It would go out as it stands in your mail."
            : "\(list(gaps)) would go out as they stand in your mail."
    }
}
