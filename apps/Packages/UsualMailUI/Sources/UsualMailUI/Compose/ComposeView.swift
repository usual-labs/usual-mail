import SwiftUI
import UsualMailDesign
import UsualMailKit

/// Writing a mail, in a window of its own on the Mac and in a sheet on the iPhone, on the card's ground: the company it
/// goes out from in its colour on top (`ComposeBand`), whom it goes to and what it is about, the person's words, its files, and the mail it
/// answers folded below. It saves itself as it is written; closing keeps it as a draft, and Send holds it ten seconds
/// on the server so it can be taken back (`SendStrip`). A mail that waits for its time is shown and changed only once
/// it is taken back. In a reply session (`ReplySessionView`) the mail it answers stands over the words, and sending goes
/// on to the next.
struct ComposeView: View {
    @Bindable var model: ComposeModel
    /// The reply session it is a mail of.
    var session: ReplySession? = nil
    /// Room over the foot for the session's strips, and how tall the foot is, which they stand over.
    var room: CGFloat = 0
    var footHeight: Binding<CGFloat> = .constant(ComposeFoot.height)
    /// Closes the window or the sheet: the mail is saved, sent or thrown away.
    let leave: () -> Void
    @Environment(MailStore.self) private var store
    @Environment(\.speechListener) private var listener
    @Environment(\.dynamicTypeSize) private var textSize
    @Environment(\.stacksLines) private var stacks
    @FocusState private var focus: ComposeFocus?
    @State private var showsCopies = false
    /// Whether a session's composer shows its people and subject, which the mail over it says already.
    @State private var showsAddress = false
    @State private var asks = false
    @State private var question = ComposeQuestion.throwAway
    @State private var dropping = false
    @State private var height: CGFloat = 0
    /// The answer being said aloud, in a card in the foot's place.
    @State private var speaking: Speaking?
    @AppStorage(SpokenLanguage.key) private var language = ""

    #if os(iOS)
        static let inset: CGFloat = 16
    #else
        static let inset: CGFloat = 20
    #endif

    var body: some View {
        VStack(spacing: 0) {
            ComposeBand(model: model, session: session, close: close) { send() }
                .disabled(speaking != nil)
                .opacity(speaking == nil ? 1 : 0.4)
            content
        }
        .background { ComposeGround(inbox: model.inbox) }
        .task {
            await model.open()
            startWriting()
        }
        .onChange(of: model.phase) { _, phase in
            // A session goes on instead.
            if phase == .finished, session == nil { leave() }
            // Sent on another device meanwhile, or taken over by another composer.
            if phase != .writing { hush() }
        }
        .onDisappear { speaking?.cancel() }
        .onChange(of: focus) { old, _ in
            // Leaving a line of people makes chips of what was typed there.
            guard case .people(let field) = old else { return }
            model.takeTyped(in: field)
            model.clearSuggestions()
        }
        .onChange(of: model.drafting) { old, new in
            #if os(macOS)
                // Their words are written out: it is there to be read and changed.
                if old.spoken, old.isWriting, !new.isWriting, focus == nil, speaking == nil { focus = .body }
            #endif
            guard let words = DraftedWords.news(from: old, to: new) else { return }
            AccessibilityNotification.Announcement(words).post()
        }
        .background { shortcuts }
        .alert(question.title, isPresented: $asks, presenting: question) { question in
            switch question {
            case .throwAway:
                Button("Throw away", role: .destructive) { Task { await model.discard() } }
            case .unsaved:
                Button("Close without saving", role: .destructive) {
                    model.leaveUnsaved()
                    if session != nil { close() }
                }
            case .open(_, let date):
                // Red as the others are, so that Return, which the person may still be typing, doesn't press it.
                Button("Send anyway", role: .destructive) { deliver(at: date) }
            }
            Button("Keep writing", role: .cancel) {
                if case .open(let gaps, _) = question { OpenGap.select(gaps[0]) }
            }
        } message: {
            Text(verbatim: $0.detail(model.saved))
        }
    }

    private func ask(_ question: ComposeQuestion) {
        self.question = question
        asks = true
    }

    @ViewBuilder private var content: some View {
        switch model.phase {
        case .loading:
            ProgressView().controlSize(.small)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        case .gone(let words): nothing(words)
        // Outside a session `ComposeHost` shows that one.
        case .elsewhere: nothing(Self.openElsewhere)
        case .writing where model.inboxId == nil:
            SenderChoice(model: model) { focus = .people(.to) }
        case .writing, .planned, .sending, .finished:
            letter
        }
    }

    static let openElsewhere = "You are writing this answer in another window."

    /// Nothing to write here, and why.
    private func nothing(_ words: String) -> some View {
        VStack(spacing: 16) {
            Text(verbatim: words)
                .sans(ComposeType.body)
                .foregroundStyle(Theme.secondary)
                .multilineTextAlignment(.center)
            Button {
                if let session { Task { await session.next() } } else { leave() }
            } label: {
                PaperButtonLabel(title: session == nil ? "Close" : "Go on")
            }
            .buttonStyle(PlainControlStyle())
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private var letter: some View {
        VStack(alignment: .leading, spacing: 0) {
            if case .planned(let date) = model.phase {
                PlannedNote(date: date, now: store.now) { Task { await model.takeBack() } }
            } else if let failure = model.failure {
                ComposeNote(words: failure.isEmpty ? "It didn't go out." : "It didn't go out. \(failure)")
            }
            if let note = model.note { ComposeNote(words: note).transition(.blurReveal) }
            page
            if let problem = model.problem {
                Text(verbatim: problem)
                    .sans(ComposeType.note)
                    .foregroundStyle(UsualColor.danger)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.vertical, 6)
                    .transition(.blurReveal)
            }
            Color.clear.frame(height: room)
            foot.onGeometryChange(for: CGFloat.self) {
                $0.size.height
            } action: {
                footHeight.wrappedValue = $0
            }
            // The page gives way to what the person says.
            .layoutPriority(1)
        }
        .padding(.horizontal, Self.inset)
        .onGeometryChange(for: CGFloat.self) {
            $0.size.height
        } action: {
            height = $0
        }
        .animation(Motion.move, value: model.problem)
        .animation(Motion.move, value: model.note)
        .animation(Motion.move, value: hasKeyboard)
        .animation(Motion.move, value: room)
        .animation(Motion.move, value: model.files)
        .animation(Motion.move, value: speaking == nil)
        .overlay {
            if dropping {
                RoundedRectangle(cornerRadius: 12)
                    .strokeBorder(InboxTint.ink(model.inbox), style: StrokeStyle(lineWidth: 2, dash: [6, 4]))
                    .background(InboxTint.band(model.inbox), in: RoundedRectangle(cornerRadius: 12))
                    .padding(8)
                    .allowsHitTesting(false)
            }
        }
        // What another app drags here that isn't a file yet, such as a picture.
        .dropDestination(for: HandedFile.self) { dropped, _ in
            guard model.phase == .writing else { return false }
            model.add(dropped.map { NewFile(name: $0.name, mimeType: $0.mimeType, data: $0.data) })
            return true
        } isTargeted: {
            dropping = $0 && model.phase == .writing
        }
        #if os(macOS)
            .overlay {
                FileCatcher(takes: model.phase == .writing) {
                    dropping = $0
                } drop: {
                    model.add(filesAt: $0)
                }
                .allowsHitTesting(false)
                .accessibilityHidden(true)
            }
        #endif
    }

    /// The buttons, or the card that listens, with the keys that go with it.
    @ViewBuilder private var foot: some View {
        if let speaking {
            SpokenAnswerCard(model: model, speaking: speaking, room: height, close: hush).transition(.blurReveal)
        } else {
            VStack(spacing: 0) {
                Rectangle().fill(Theme.cardRule).frame(height: 1)
                ComposeFoot(model: model, send: { send(at: $0) }, discard: discard, speak: speak) {
                    if hasKeyboard { focus = nil }
                }
            }
            .transition(.opacity)
        }
    }

    /// What lies between the notes on top and the foot.
    @ViewBuilder private var page: some View {
        #if os(iOS)
            if session != nil {
                SessionPage(typing: focus == .body, text: model.body) {
                    mail
                    address
                } words: {
                    words
                } rest: {
                    underWords
                }
            } else {
                still
            }
        #else
            still
        #endif
    }

    /// The page standing still, its words scrolling in their own room.
    @ViewBuilder private var still: some View {
        if session != nil { mail }
        address.zIndex(1)
        // What gives way when there is little room, with a keyboard up: never the lines above or the foot.
        VStack(alignment: .leading, spacing: 0) {
            words
            underWords
        }
        .frame(minHeight: 0, maxHeight: .infinity, alignment: .top)
        .clipped()
    }

    /// In a session, the mail it answers.
    private var mail: some View {
        SessionMail(model: model, folded: hasKeyboard, height: height * SessionMail.share) { focus = nil }
    }

    private var underWords: some View {
        VStack(alignment: .leading, spacing: 0) { notes }.disabled(speaking != nil)
    }

    @ViewBuilder private var notes: some View {
        // The words have the room while they are written; an answer that waits is one line.
        if !hasKeyboard || model.drafting.ready != nil {
            DraftedNote(model: model) { gap in
                focus = .body
                OpenGap.select(gap)
            }
        }
        ComposeFiles(model: model)
        // At the accessibility sizes its line is four, half of what an iPhone's keyboard leaves.
        if session == nil, !(hasKeyboard && textSize.isAccessibilitySize) {
            AnsweredMail(model: model) { focus = nil }
        }
    }

    /// Whether the iPhone's keyboard takes the room under the words.
    private var hasKeyboard: Bool {
        #if os(iOS)
            focus != nil
        #else
            false
        #endif
    }

    /// Whether the people take one line: in a session, until they are opened, and on the iPhone while the words are
    /// written, once they would take more. Not while something typed there isn't an address.
    private var folds: Bool {
        guard model.typed.isEmpty, !model.recipients.isEmpty else { return false }
        if session != nil, !showsAddress { return true }
        return hasKeyboard && focus == .body
            && (showsCopies || !model.cc.isEmpty || !model.bcc.isEmpty || model.to.count > 1
                || textSize.isAccessibilitySize)
    }

    /// Whether the subject shows: in a session only with the people, and not while the words are written at an
    /// accessibility size on the iPhone, where they would have no room left.
    private var showsSubject: Bool {
        if textSize.isAccessibilitySize, hasKeyboard, folds { return false }
        return session == nil || showsAddress
    }

    /// Reply all, for an answer that leaves out others the mail went to.
    private var answerEveryone: (() -> Void)? {
        model.leavesOthersOut ? { model.answerEveryone() } : nil
    }

    /// Whom it goes to and what it is about.
    private var address: some View {
        VStack(spacing: 0) {
            let copies = showsCopies || !model.cc.isEmpty || !model.bcc.isEmpty
            if folds {
                FoldedPeople(model: model, answerEveryone: answerEveryone) {
                    showsAddress = true
                    focus = .people(.to)
                }
            } else {
                PeopleField(
                    field: .to, model: model, focus: $focus, answerEveryone: answerEveryone,
                    showCopies: copies
                        ? nil
                        : {
                            showsCopies = true
                            focus = .people(.cc)
                        }
                )
                .zIndex(3)
                if copies {
                    PeopleField(field: .cc, model: model, focus: $focus).zIndex(2)
                    PeopleField(field: .bcc, model: model, focus: $focus).zIndex(1)
                }
            }
            if showsSubject {
                // Where its name would take half the line, it stands in the empty field instead.
                ComposeRow(title: stacks ? "" : "Subject") {
                    TextField("Subject", text: $model.subject, prompt: Text(verbatim: stacks ? "Subject" : ""))
                        .labelsHidden()
                        .textFieldStyle(.plain)
                        .sans(ComposeType.field, weight: .medium)
                        .foregroundStyle(Theme.ink)
                        .grownFrame(height: ComposeType.chip)
                        .focused($focus, equals: .subject)
                        .onSubmit { focus = .body }
                        .submitLabel(.next)
                }
            }
        }
        .disabled(isStill)
        .animation(Motion.leave, value: folds)
    }

    private var words: some View {
        Self.set(TextEditor(text: $model.body))
            .foregroundStyle(model.isBeingReplaced ? Theme.sectionTitle : Theme.ink)
            .scrollContentBackground(.hidden)
            .focused($focus, equals: .body)
            // The editor sets its text a few points in; level with the lines above.
            .padding(.horizontal, -5)
            .padding(.top, 10)
            .overlay(alignment: .topLeading) {
                if model.body.isEmpty {
                    ViewThatFits(in: .vertical) {
                        prompt(drafts: model.canDraft)
                        // Large text leaves too few lines for the way with Draft, whose button says its name.
                        prompt(drafts: false)
                    }
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
                }
            }
            .frame(minHeight: TextSize.grownInBars(Self.leastWords, at: textSize), maxHeight: .infinity)
            .disabled(isStill)
            .accessibilityLabel("Message")
    }

    /// Whether its fields take no typing now.
    private var isStill: Bool { model.phase != .writing || speaking != nil }

    private func prompt(drafts: Bool) -> some View {
        Text(verbatim: model.drafting.isWriting ? "Writing…" : Self.prompt(model.kind, drafts: drafts))
            .sans(ComposeType.body)
            .foregroundStyle(Theme.sectionTitle)
            .padding(.top, Self.promptTop)
    }

    /// The words' type.
    static func set(_ words: some View) -> some View {
        words.sans(ComposeType.body).lineSpacing(3)
    }

    /// The least height of the page for them, which grows as a bar does.
    static let leastWords: CGFloat = 96

    /// What the empty page says. `drafts`: the AI writes an answer when asked.
    static func prompt(_ kind: ComposeModel.Kind, drafts: Bool = false) -> String {
        switch kind {
        case .new: "Write your mail"
        case .reply: drafts ? "Write your answer, or a few words and press Draft" : "Write your answer"
        case .forward: "Add a few words, or none"
        }
    }

    #if os(iOS)
        private static let promptTop: CGFloat = 18
    #else
        private static let promptTop: CGFloat = 10
    #endif

    // MARK: What the person does

    /// Puts the keyboard where writing starts. One that didn't go out is read first, with why, and so are the mail a
    /// session shows, which the iPhone's keyboard would cover, and an answer the AI is writing from what was said.
    private func startWriting() {
        guard model.phase == .writing, model.inboxId != nil, model.failure == nil, !model.isWritingOut else { return }
        #if os(iOS)
            guard session == nil else { return }
        #endif
        focus = model.recipients.isEmpty ? .people(.to) : .body
    }

    /// Listens to what the person says, for the AI to write out after what stands here.
    private func speak() {
        guard model.canDraft, model.phase == .writing, speaking == nil else { return }
        focus = nil
        let speaking = Speaking(listener: listener, language: language, limit: model.roomToSpeak)
        speaking.begin()
        self.speaking = speaking
    }

    /// Closes that, with what was said.
    private func hush() {
        speaking?.cancel()
        speaking = nil
    }

    private func send(at date: Date? = nil) {
        guard model.canSend, speaking == nil else { return }
        let open = model.openGaps
        if open.isEmpty { deliver(at: date) } else { ask(.open(open, at: date)) }
    }

    private func deliver(at date: Date?) {
        Task {
            if let session { await session.send(at: date) } else { await model.send(at: date) }
        }
    }

    private func close() {
        // Esc closes what lies over the page first.
        if speaking != nil { return hush() }
        if !model.suggestions.isEmpty { return model.clearSuggestions() }
        guard model.phase != .sending else { return }
        Task {
            if let session {
                if await session.close() { leave() } else { ask(.unsaved) }
            } else if await !model.close() {
                ask(.unsaved)
            }
        }
    }

    /// Not in a session, where a mail is left by going on.
    private var discard: (() -> Void)? {
        session == nil ? { throwAway() } : nil
    }

    private func throwAway() {
        guard model.hasContent || model.draftId != nil else {
            Task { await model.discard() }
            return
        }
        ask(.throwAway)
    }

    /// Esc, and on the Mac ⌘W, close it as the x does.
    private var shortcuts: some View {
        ZStack {
            Button("") { close() }.keyboardShortcut(.cancelAction)
            #if os(macOS)
                Button("") { close() }.keyboardShortcut("w", modifiers: .command)
            #endif
        }
        .buttonStyle(.plain)
        .opacity(0)
        .frame(width: 0, height: 0)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}
