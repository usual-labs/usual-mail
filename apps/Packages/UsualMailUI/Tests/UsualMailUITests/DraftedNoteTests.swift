import AppKit
import SwiftUI
import Testing

@testable import UsualMailKit
@testable import UsualMailUI

/// The AI's part in the composer (docs/contract-drafting.md): what its button offers, the note under what it wrote, the
/// places it left open, and the question before one of them goes out.
@MainActor
struct DraftedNoteTests {
    /// A reply being written on a server whose AI drafts.
    private func answering(_ thread: String = "thr_16", drafts: Bool = true) async throws -> ComposeModel {
        let store = try await heldStore()
        if drafts { store.serverInfo = ServerInfo(name: "usual-mail", version: "0.4.0", apiVersion: 1, drafting: true) }
        let model = ComposeModel(.reply(threadId: thread), store: store)
        await model.open()
        model.saveDelay = .seconds(600)
        return model
    }

    private func answer(
        _ text: String, gaps: [String] = [], check: [String] = [], instead: [String] = [], sentRead: Int = 2,
        spoken: Bool = false
    ) -> Drafting.Answer {
        Drafting.Answer(
            DraftAskResult(text: text, gaps: gaps, check: check, instead: instead, sentRead: sentRead, ai: .working),
            points: nil, spoken: spoken)
    }

    private func show(_ answer: Drafting.Answer, in model: ComposeModel) {
        model.drafting.answer = answer
        model.drafting.gaps = answer.gaps
        model.body = answer.text
    }

    /// How tall the note is, 600 wide.
    private func height(_ model: ComposeModel) -> CGFloat {
        NSHostingView(rootView: DraftedNote(model: model) { _ in }.frame(width: 600)).fittingSize.height
    }

    // MARK: Words

    @Test func itSaysWhatItWasWrittenFrom() {
        #expect(DraftedWords.source(answer("x", sentRead: 0)) == "Drafted from this mail. Read it before you send it.")
        #expect(
            DraftedWords.source(answer("x", sentRead: 1))
                == "Drafted from this mail and one you sent. Read it before you send it.")
        #expect(
            DraftedWords.source(answer("x", sentRead: 5))
                == "Drafted from this mail and 5 you sent. Read it before you send it.")
        #expect(
            DraftedWords.source(answer("x", sentRead: 0, spoken: true))
                == "Drafted from what you said and this mail. Read it before you send it.")
        #expect(
            DraftedWords.source(answer("x", sentRead: 3, spoken: true))
                == "Drafted from what you said, this mail and 3 you sent. Read it before you send it.")
    }

    @Test func theQuestionNamesWhatIsStillOpen() {
        #expect(DraftedWords.stillOpen(["[price]"]) == "[price] isn't filled in")
        #expect(DraftedWords.stillOpenDetail(["[price]"]) == "It would go out as it stands in your mail.")
        #expect(DraftedWords.stillOpen(["[price]", "[date]"]) == "2 places aren't filled in")
        #expect(
            DraftedWords.stillOpenDetail(["[price]", "[date]", "[name]"])
                == "[price], [date] and [name] would go out as they stand in your mail.")
        #expect(
            DraftedWords.fill("[price]") == "Fill in [price]"
                && DraftedWords.fill(4) == "Fill in the 4 places in brackets")
    }

    @Test func draftSaysWhatItDoesNow() async throws {
        let model = try await answering()
        #expect(model.canDraft && DraftedWords.explained(model) == "Writes an answer for you")
        model.body = "the first one"
        #expect(DraftedWords.explained(model) == "Writes your words out as an answer")
        show(answer("Let's take the first one."), in: model)
        #expect(DraftedWords.explained(model) == "Writes another answer")
        #expect(try await answering(drafts: false).canDraft == false)
    }

    @Test func voiceOverHearsThatItIsWritten() {
        var old = Drafting()
        old.isWriting = true
        var new = old
        new.isWriting = false
        #expect(DraftedWords.news(from: old, to: new) == nil)  // stopped, or refused
        new.answer = answer("Hi", sentRead: 0)
        #expect(
            DraftedWords.news(from: old, to: new)
                == "Your answer is written. Drafted from this mail. Read it before you send it.")
        // Undo and an answer that waits: the first says nothing of its own.
        #expect(DraftedWords.news(from: new, to: Drafting()) == nil)
        var waits = Drafting()
        waits.ready = answer("Hi")
        #expect(DraftedWords.news(from: old, to: waits) == DraftedWords.ready)
        #expect(DraftedWords.news(from: waits, to: waits) == nil)
    }

    // MARK: The note

    @Test func theNoteShowsWhatThereIsToLookAt() async throws {
        #expect(Theme.registerFonts().isEmpty)
        let model = try await answering()
        #expect(height(model) == 0)
        show(answer("Hi Sam"), in: model)
        let source = height(model)
        #expect(source > 20)
        show(answer("It costs [price].", gaps: ["[price]"]), in: model)
        let gap = height(model)
        #expect(gap > source + 14)
        show(answer("It costs [price].", gaps: ["[price]"], check: ["You promise a price."]), in: model)
        #expect(height(model) > gap + 14)
        // Filled in, its line goes; and the other answers go once the words are the person's own.
        model.body = "It costs 40."
        #expect(height(model) < gap + 14)
        show(answer("Hi Sam", instead: ["Take the first one", "Ask for a call"]), in: model)
        #expect(height(model) > source + 26)
        model.body = "Hi Sam!"
        #expect(height(model) == source)
        // Many places are one line.
        let many = (1...6).map { "[place \($0)]" }
        show(answer(many.joined(separator: " "), gaps: many), in: model)
        #expect(height(model) == gap)
        // Nothing to say about an empty page.
        model.body = ""
        #expect(height(model) == 0)
        model.drafting.ready = answer("Hi")
        #expect(height(model) > 10 && height(model) < source)
    }

    // MARK: Open places

    @Test func aPlaceLeftOpenIsSelectedInTheEditor() async throws {
        let model = try await answering()
        show(answer("Hi Sam,\n\nIt costs [price] on [day].", gaps: ["[price]", "[day]"]), in: model)
        let host = NSHostingView(
            rootView: ComposeView(model: model) {}.environment(model.store).frame(width: 640, height: 620))
        let window = NSWindow(
            contentRect: NSRect(x: -4_000, y: -4_000, width: 640, height: 620), styleMask: [.titled],
            backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.contentView = host
        defer { window.close() }
        try await waitUntil("the editor holds it") {
            host.layoutSubtreeIfNeeded()
            return OpenGap.editor(holding: "[day]", in: host) != nil
        }
        let editor = try #require(OpenGap.editor(holding: "[day]", in: host))
        OpenGap.select("[day]", in: editor)
        #expect((editor.string as NSString).substring(with: editor.selectedRange()) == "[day]")
        #expect(OpenGap.editor(holding: "[place]", in: host) == nil)
        // Typed over, it is filled in.
        editor.insertText("Friday", replacementRange: editor.selectedRange())
        #expect(model.body == "Hi Sam,\n\nIt costs [price] on Friday." && model.openGaps == ["[price]"])
    }
}
