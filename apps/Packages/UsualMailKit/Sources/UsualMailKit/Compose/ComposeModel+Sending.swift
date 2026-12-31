import Foundation

extension ComposeModel {
    /// Whether Send can be pressed: there is someone to send to, or something typed that may be them, and an answer says
    /// something or carries a file. Not while what the person said is being written out.
    public var canSend: Bool {
        phase == .writing && inboxId != nil && !isEmptyAnswer && !isWritingOut
            && (!recipients.isEmpty || typed.values.contains { !$0.trimmingCharacters(in: .whitespaces).isEmpty })
    }

    private var isEmptyAnswer: Bool {
        kind == .reply && files.isEmpty && body.allSatisfy(\.isWhitespace)
    }

    /// Send pressed this soon after a mail or the AI's answer came up is about what stood there before: ⌘Return twice in
    /// a reply session, where the next mail comes up with its answer written.
    static let justCameUp: TimeInterval = 1
    /// Presses closer together than this are one key held down.
    static let held: TimeInterval = 0.3

    /// Whether Send is pressed too soon to be about what stands here, or held down since it was.
    private func comesTooSoon() -> Bool {
        guard let cameUp, store.now.timeIntervalSince(cameUp) < Self.justCameUp else { return false }
        self.cameUp = max(cameUp, store.now.addingTimeInterval(Self.held - Self.justCameUp))
        return true
    }

    /// Sends it: held about ten seconds so it can be taken back, or at `date`. False when it stays here, with the
    /// reason in `problem`. The files still going up go first.
    @discardableResult
    public func send(at date: Date? = nil) async -> Bool {
        // The sample's clock stands still, and nothing is sent there.
        guard phase == .writing, !isEmptyAnswer, !isWritingOut, store.isSample || !comesTooSoon() else { return false }
        if let replaced, store.now.timeIntervalSince(replaced.at) < Self.justReplaced { return stay(replaced.words) }
        stopDrafting()
        for field in Field.allCases where !takeTyped(in: field) {
            problem = "“\(typed[field] ?? "")” isn't an email address."
            return false
        }
        guard !recipients.isEmpty else {
            problem = "Say who it goes to first."
            return false
        }
        guard !store.isSample else {
            problem = Onboarding.Sample.noSending
            return false
        }
        problem = nil
        phase = .sending
        let task = Task {
            defer { sending = nil }
            return await sendNow(at: date)
        }
        sending = task
        return await task.value
    }

    private func sendNow(at date: Date?) async -> Bool {
        let pressed = store.now
        if missingFile == nil { await uploading?.value }
        if let missingFile {
            return stay("“\(missingFile.name)” isn't on the mail. Take it off, or add it again.")
        }
        guard await save(anyway: true), let draftId else {
            if case .failed(let words) = saved { return stay(words) }
            return stay("This mail couldn't be saved, so it wasn't sent.")
        }
        // It became a draft of its own as it was saved, maybe without its files: to be looked at first.
        if let replaced, replaced.at >= pressed { return stay(replaced.words) }
        // Such as a file that couldn't be taken off.
        if let problem { return stay(problem) }
        switch await handOver(draftId, at: date) {
        case .onItsWay:
            finish()
            return true
        case .stays(let words): return stay(words)
        case .elsewhere(let draft):
            if let draft { showGoing(draft) } else { phase = .gone(Self.alreadySent) }
            store.startRefresh()
            return false
        }
    }

    /// What came of asking the server to send it.
    private enum Handed {
        case onItsWay
        /// It doesn't go, and why.
        case stays(String)
        /// Another device sent it before: the draft on its way, or nil once that is gone.
        case elsewhere(Draft?)
    }

    /// Asks the server to send the draft as it stands here. Asking twice never sends it twice, so when no answer comes it
    /// looks what became of the draft, and asks once more if that still waits.
    private func handOver(_ id: String, at date: Date?, again: Bool = false) async -> Handed {
        let hold = date == nil ? SendInput.undoHold : nil
        let send = UnansweredSend(heldUntil: hold.map { store.now.addingTimeInterval(TimeInterval($0)) })
        do {
            _ = try await store.sendDraft(
                id, SendInput(at: date, undoSeconds: hold, tz: TimeZone.current.identifier, version: version))
            unansweredSend = nil
            return .onItsWay
        } catch {
            guard let refusal = error as? APIError else { return .stays(words(for: error)) }
            let unanswered = refusal.mayHaveArrived
            guard unanswered || refusal.code == .conflict || refusal.code == .notFound else {
                return .stays(words(for: error))
            }
            if unanswered { unansweredSend = send }
            // A server that took its time once would take it again.
            guard !refusal.ranOutOfTime, let standing = try? await standing(of: id) else {
                return .stays(unansweredSend == nil ? words(for: error) : Self.maybeOnItsWay)
            }
            switch standing {
            case .open(let draft): return await handOverAgain(draft, at: date, after: refusal, again: again)
            case .going(let draft):
                guard unansweredSend != nil else { return .elsewhere(draft) }
                pickUp(draft)
            case .sent(let draft):
                guard unansweredSend != nil else { return .elsewhere(draft) }
                pickUp(sent: draft)
            case .deleted:
                // What stands here is kept as a draft of its own, as by any save after that (`ComposeModel+Saving`).
                savedRevision = -1
                if await save() { return .stays(Self.notThisOne) }
                if case .failed(let words) = saved { return .stays(words) }
                return .stays(words(for: error))
            }
            store.startRefresh()
            return .onItsWay
        }
    }

    /// The draft still waits to be sent. Something stood in the way, somebody changed it, or the request got lost.
    private func handOverAgain(_ draft: Draft, at date: Date?, after refusal: APIError, again: Bool) async -> Handed {
        unansweredSend = nil
        if draft.version == version {
            guard refusal.mayHaveArrived, !again else { return .stays(words(for: refusal)) }
        } else if replace(with: draft) || again {
            // Changed since. When it still says the same it goes, else it is to be read again.
            return .stays(Self.changed(draft))
        }
        return await handOver(draft.id, at: date, again: true)
    }

    /// Back to writing, with the reason.
    private func stay(_ words: String) -> Bool {
        phase = .writing
        problem = words
        return false
    }

    /// What the server's refusal means here.
    func words(for error: any Error) -> String {
        guard let refusal = error as? APIError else { return error.localizedDescription }
        if refusal.code == .unauthorized { store.onUnauthorized?() }
        if refusal.code == .conflict, let inbox, inbox.isPaused { return inbox.pausedWords(.sending) }
        return refusal.message
    }
}
