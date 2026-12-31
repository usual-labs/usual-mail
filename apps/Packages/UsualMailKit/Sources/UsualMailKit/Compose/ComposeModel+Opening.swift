import Foundation

extension ComposeModel {
    static let mailGone = "That mail isn't here any more."
    static let draftGone = "This draft isn't here any more. It was sent or deleted somewhere else."
    static let onItsWay = "This mail is going out now."
    static let alreadySent = "This mail has been sent."
    static let openAlready = "You are writing this mail already."

    /// Fills the composer: with the mail it answers or passes on, or with the draft. Once; asked again meanwhile, it
    /// waits for that.
    public func open() async {
        guard phase == .loading else { return }
        let task = opening ?? Task { await fillIn() }
        opening = task
        await task.value
        opening = nil
    }

    private func fillIn() async {
        store.composers.add(self)
        // How much the files may weigh.
        if store.serverInfo == nil { Task { await store.loadServerInfo() } }
        switch target.kind {
        case .new: openNew()
        case .reply: await openAnswer(all: false)
        case .replyAll: await openAnswer(all: true)
        case .forward: await openForward()
        case .draft: await openDraft()
        }
        if let said {
            self.said = nil
            say(said.words, writesOut: said.writesOut)
        }
    }

    private func openNew() {
        let inboxes = store.lists.inboxes
        let inbox = target.inboxId.flatMap(store.lists.inbox(id:)) ?? (inboxes.count == 1 ? inboxes.first : nil)
        inboxId = inbox?.id
        from = inbox?.sendAddresses.first?.email
        blank = input()
        phase = .writing
    }

    private func openAnswer(all: Bool) async {
        guard let (detail, message) = await mail() else { return }
        original = message
        conversation = detail
        let inbox = store.lists.inbox(id: message.inboxId)
        let reply = DraftInput.reply(to: message, in: inbox, all: all)
        start(from: reply)
        // Their own unfinished answer to the same people goes on, rather than a second beside it.
        let unfinished = detail.drafts.last {
            guard case .person = $0.createdBy else { return false }
            return $0.state == .draft && $0.inReplyToMessageId == message.id
                && DraftInput(editing: $0).recipients == reply.recipients
        }
        if let unfinished {
            switch await hold(on: unfinished) {
            case .none: load(unfinished)
            case .leaving: return await openAnswer(all: all)
            case .elsewhere: return
            }
        }
        phase = .writing
    }

    /// Who else has a draft open.
    private enum Hold {
        case none
        /// A composer that was just closing. It is gone now, so the draft is looked at again: it may say more, or be
        /// gone too.
        case leaving
        /// Two would save over each other: the other one is shown instead.
        case elsewhere
    }

    private func hold(on draft: Draft) async -> Hold {
        guard let other = store.composers.composer(ofDraft: draft.id), other !== self else { return .none }
        if let leaving = other.leaving {
            _ = await leaving.value
            return phase == .loading ? .leaving : .elsewhere
        }
        // What the person said goes there too.
        if let said { other.say(said.words, writesOut: said.writesOut) }
        phase = other.target == target ? .gone(Self.openAlready) : .elsewhere(other.target)
        return .elsewhere
    }

    private func openForward() async {
        guard let (_, message) = await mail() else { return }
        original = message
        start(from: DraftInput.forward(message, from: store.lists.inbox(id: message.inboxId)))
        phase = .writing
        // Its files show once the server has the draft: it lists them, so one can be taken off.
        if message.attachments.contains(where: { !$0.inline }) { await save(anyway: true) }
    }

    private func openDraft() async {
        let found = await localDraft()
        guard phase == .loading else { return }
        guard let draft = found else {
            phase = .gone(Self.draftGone)
            return
        }
        switch draft.state {
        case .sending: phase = .gone(Self.onItsWay)
        case .sent: phase = .gone(Self.alreadySent)
        case .draft, .queued, .failed, .unknown:
            switch await hold(on: draft) {
            case .none: load(draft)
            case .leaving: return await openDraft()
            case .elsewhere: return
            }
            if let answered = draft.inReplyToMessageId ?? draft.forwardOf { original = await message(answered) }
            if let thread = draft.threadId { conversation = try? await store.local.detail(threadId: thread) }
            guard phase == .loading else { return }
            phase = draft.state == .queued ? .planned(draft.sendAt ?? store.now) : .writing
        }
    }

    private func localDraft() async -> Draft? {
        guard let id = target.draftId else { return nil }
        return try? await store.local.draft(id: id)
    }

    /// Takes a planned mail back, to change it. It stays a draft until it is sent again.
    public func takeBack() async {
        guard case .planned(let date) = phase, let draftId else { return }
        guard let draft = await store.takeBack(draftID: draftId) else {
            // The window says why; the mail may be gone.
            let still = try? await store.local.draft(id: draftId)
            if still?.state != .queued { phase = .gone(Self.alreadySent) }
            return
        }
        load(draft)
        wasPlanned = date
        phase = .writing
    }

    /// The conversation and its mail to answer or pass on: the copy on this device, or the server's when that hasn't the
    /// conversation's newest mail, as a list may offer to answer one that wasn't opened since.
    private func mail() async -> (ThreadDetail, Message)? {
        if let id = target.threadId {
            var detail = try? await store.local.detail(threadId: id)
            if detail?.holdsNewest != true { detail = await store.detail(threadID: id) }
            let usual = target.newest == true ? detail?.messages.last : detail?.answered
            let found = target.messageId.map { wanted in detail?.messages.first { $0.id == wanted } } ?? usual
            // Closed meanwhile: nothing opens any more.
            guard phase == .loading else { return nil }
            if let detail, let found { return (detail, found) }
        }
        phase = .gone(Self.mailGone)
        return nil
    }

    private func message(_ id: String) async -> Message? {
        try? await store.local.message(id: id)
    }

    /// The fields as the composer fills them; until they are changed nothing is kept.
    private func start(from input: DraftInput) {
        fill {
            inboxId = input.inboxId
            threadId = input.threadId
            inReplyToMessageId = input.inReplyToMessageId
            forwardOf = input.forwardOf
            from = input.from
            to = input.to
            cc = input.cc ?? []
            bcc = input.bcc ?? []
            subject = input.subject
            body = input.body
            quote = input.quote ?? true
        }
        blank = input
    }

    /// Shows a draft the server has.
    func load(_ draft: Draft) {
        start(from: DraftInput(editing: draft))
        kind = draft.forwardOf != nil ? .forward : draft.threadId != nil ? .reply : .new
        if kind == .reply { fill { quote = draft.quote ?? false } }
        blank = nil
        failure = draft.state == .failed ? draft.error : nil
        drafting.gaps = Self.gaps(in: draft.body)
        saved = .saved
        savedRevision = revision
        known = [DraftInput(saying: draft)]
        take(draft)
    }

    /// The server's copy: its id, version and files. The words stay the composer's.
    func take(_ draft: Draft) {
        guard draft.version >= version else { return }
        version = draft.version
        draftId = draft.id
        serverFiles = draft.files ?? []
    }
}
