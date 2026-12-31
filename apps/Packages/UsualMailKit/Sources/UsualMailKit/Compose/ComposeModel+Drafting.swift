import Foundation

/// The AI's part in a mail being written: an answer it wrote because the person asked (docs/contract-drafting.md), put
/// in the place of what stood there, and the way back to that.
public struct Drafting: Hashable, Sendable {
    /// An answer as the AI wrote it.
    public struct Answer: Hashable, Sendable {
        public let text: String
        /// What to look at before it goes out.
        public let check: [String]
        /// Other answers the person may want instead, a few words each.
        public let instead: [String]
        /// How many of the person's own mails it read for how they write.
        public let sentRead: Int
        let gaps: [String]
        /// What the person asked it to say, if anything, and whether they said that aloud.
        let points: String?
        public let spoken: Bool

        init(_ result: DraftAskResult, points: String?, spoken: Bool) {
            text = result.text
            check = result.check
            instead = result.instead
            sentRead = result.sentRead
            gaps = result.gaps
            self.points = points
            self.spoken = spoken
        }
    }

    /// What stood there before an answer took its place.
    struct Step: Hashable, Sendable {
        let body: String
        let answer: Answer?
        let spoken: Bool
    }

    /// True while the AI writes.
    public internal(set) var isWriting = false
    /// What stood there when it was asked: its answer takes the place of that, and of nothing typed since.
    var asked = ""
    /// Whether the words that stand there were said aloud and not written out yet (`ComposeModel.say`).
    public internal(set) var spoken = false
    /// The answer the words came from. The person may have changed them since (`ComposeModel.isAsDrafted`).
    public internal(set) var answer: Answer?
    /// One that came while the person went on typing: it waits beside their words until they take it.
    public internal(set) var ready: Answer?
    var earlier: [Step] = []
    /// The places left open so far for something only the person knows, whether or not they still stand in the words.
    var gaps: [String] = []
}

extension MailStore {
    /// Whether the server's AI writes an answer when asked: it says it can (`ServerInfo.drafting`), and it is set up. One
    /// that is paused or in trouble says so when asked.
    public var draftsAnswers: Bool { asksAI(serverInfo?.drafting) }
}

extension ComposeModel {
    static let tooMuchToDraftFrom = "That is more text than the AI takes in at once. Shorten it first."
    static let noDraft = "The AI had no answer this time. Try again, or type a few words of what to say."

    /// Whether the AI can write this mail: an answer, or a nudge under one's own.
    public var canDraft: Bool { kind == .reply && store.draftsAnswers }

    /// Whether the words are the AI's as it wrote them.
    public var isAsDrafted: Bool { drafting.answer?.text == body }

    /// Whether the answer being written will take the place of the words. Not once the person has typed on.
    public var isBeingReplaced: Bool { drafting.isWriting && body == drafting.asked }

    /// Asks the AI for the answer. From the empty page it writes one of its own; from words the person typed, or
    /// changed, it writes those out; while the words are still the AI's own, another in their place. `wish` is one of the
    /// other answers it offered (`Drafting.Answer.instead`). What the person types meanwhile stays: the answer then
    /// waits beside it (`Drafting.ready`).
    public func draftAnswer(instead wish: String? = nil) {
        askForAnswer(instead: wish)
    }

    /// Takes what the person said aloud into the answer, after what stands there, and has the AI write all of it out. Where
    /// it can't, their words stay; and so they do without `writesOut`.
    public func say(_ words: String, writesOut: Bool = true) {
        let words = words.trimmingCharacters(in: .whitespacesAndNewlines)
        guard phase == .writing, !words.isEmpty else { return }
        stopDrafting()
        let before = Drafting.Step(body: body, answer: drafting.answer, spoken: drafting.spoken)
        let standing = body.trimmingCharacters(in: .whitespacesAndNewlines)
        body = standing.isEmpty ? words : "\(standing)\n\n\(words)"
        drafting.spoken = true
        guard writesOut else { return }
        // Undo goes back to what stood there; to their own words when that was nothing.
        askForAnswer(back: standing.isEmpty ? nil : before)
    }

    /// Whether what the person said is being written out: until then only their loose words stand there, and none of them
    /// go out.
    public var isWritingOut: Bool { drafting.spoken && isBeingReplaced }

    private func askForAnswer(instead wish: String? = nil, back: Drafting.Step? = nil) {
        guard phase == .writing, canDraft, !drafting.isWriting, let threadId else { return }
        let said = isAsDrafted ? drafting.answer?.points : body.trimmingCharacters(in: .whitespacesAndNewlines)
        let spoken = isAsDrafted ? drafting.answer?.spoken == true : drafting.spoken
        let points = [said, wish].compactMap(\.self).filter { !$0.isEmpty }.joined(separator: "\n")
        guard points.utf16.count <= DraftAskInput.maxPoints else {
            problem = Self.tooMuchToDraftFrom
            return
        }
        problem = nil
        drafting.ready = nil
        drafting.asked = body
        drafting.isWriting = true
        let input = DraftAskInput(
            threadId: threadId, messageId: inReplyToMessageId, points: points.isEmpty ? nil : points,
            spoken: spoken && !points.isEmpty && store.serverInfo?.spokenDrafts == true ? true : nil,
            tz: TimeZone.current.identifier)
        asking = Task { [weak self, client = store.client] in
            let result: Result<DraftAskResult, any Error>
            do {
                result = .success(try await client.askDraft(input))
            } catch {
                result = .failure(error)
            }
            guard !Task.isCancelled else { return }
            self?.take(result, points: input.points, spoken: spoken, back: back)
        }
    }

    private func take(
        _ result: Result<DraftAskResult, any Error>, points: String?, spoken: Bool, back: Drafting.Step?
    ) {
        asking = nil
        drafting.isWriting = false
        switch result {
        case .failure(let error):
            problem = words(for: error)
        case .success(let result) where result.text.isEmpty:
            problem = result.detail ?? Self.noDraft
        case .success(let result):
            let answer = Drafting.Answer(result, points: points, spoken: spoken)
            // Typing wins.
            guard body == drafting.asked else {
                drafting.ready = answer
                return
            }
            use(answer, back: back)
            cameUp = store.now
        }
    }

    /// Stops waiting for the answer.
    public func stopDrafting() {
        asking?.cancel()
        asking = nil
        drafting.isWriting = false
    }

    /// Puts the answer that waits (`Drafting.ready`) in the place of the person's words, which Undo brings back.
    public func useReadyAnswer() {
        guard phase == .writing, let ready = drafting.ready else { return }
        use(ready)
    }

    private func use(_ answer: Drafting.Answer, back: Drafting.Step? = nil) {
        drafting.earlier.append(
            back ?? Drafting.Step(body: body, answer: drafting.answer, spoken: drafting.spoken))
        drafting.ready = nil
        drafting.answer = answer
        drafting.spoken = false
        drafting.gaps += answer.gaps.filter { !drafting.gaps.contains($0) }
        body = answer.text
    }

    /// Whether Undo has something to bring back. Not once the person has changed the AI's words, which it would throw
    /// away.
    public var canUndoDraft: Bool {
        phase == .writing && isAsDrafted && !drafting.earlier.isEmpty
    }

    /// Back to what stood there before the AI's newest answer.
    public func undoDraft() {
        guard canUndoDraft, let step = drafting.earlier.popLast() else { return }
        drafting.answer = step.answer
        drafting.spoken = step.spoken
        drafting.ready = nil
        body = step.body
    }

    /// The places still open in the words, for something only the person knows: "[price]".
    public var openGaps: [String] { drafting.gaps.filter(body.contains) }

    /// What looks like such a place in a draft opened again, which doesn't say any more where they were: words in square
    /// brackets, not a number ("[1]"), a box to tick or a link.
    static func gaps(in body: String) -> [String] {
        var found: [String] = []
        for match in body.matches(of: /\[[^\[\]\n]{2,60}\](?![(\[:])/) {
            let gap = String(match.output)
            guard gap.contains(where: \.isLetter), !found.contains(gap) else { continue }
            // Not `names[index]`.
            if let before = body[..<match.range.lowerBound].last, before.isLetter || before.isNumber { continue }
            found.append(gap)
        }
        return found
    }
}
