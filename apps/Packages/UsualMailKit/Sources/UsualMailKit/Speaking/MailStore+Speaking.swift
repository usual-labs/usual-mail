import Foundation

/// What the person said aloud to answer a mail, for its composer.
public struct Said: Hashable, Sendable {
    public let words: String
    /// Whether the AI writes the answer from it at once. Else it stands there as it was said, to be gone on with.
    public let writesOut: Bool

    public init(_ words: String, writesOut: Bool = true) {
        self.words = words
        self.writesOut = writesOut
    }
}

extension MailStore {
    /// Whether an answer can start with what the person says: the server's AI writes answers, and they haven't begun this
    /// one. A begun one, or one that is open, is there to be gone on with; from there they can speak too.
    public func startsSpoken(_ target: ComposeTarget) -> Bool {
        guard draftsAnswers, target.kind == .reply || target.kind == .replyAll, let thread = target.threadId else {
            return false
        }
        let isBegun = lists.drafts(inbox: nil).contains { draft in
            guard case .person = draft.createdBy else { return false }
            return draft.threadId == thread && draft.state == .draft && draft.forwardOf == nil
        }
        let isOpen = composers.all.contains { composer in
            guard composer.kind == .reply, composer.threadId == thread else { return false }
            switch composer.phase {
            case .loading, .writing, .sending: return true
            case .planned, .finished, .elsewhere, .gone: return false
            }
        }
        return !isBegun && !isOpen
    }

    /// Puts what the person said in the composer that is open for `target`, or opening. False when there is none, so one
    /// has to open with it (`ComposeModel.init`).
    public func say(_ said: Said, to target: ComposeTarget) -> Bool {
        let composer = composers.all.first { $0.target == target && ($0.phase == .writing || $0.phase == .loading) }
        guard let composer else { return false }
        if composer.phase == .loading {
            composer.said = said
        } else {
            composer.say(said.words, writesOut: said.writesOut)
        }
        return true
    }
}
