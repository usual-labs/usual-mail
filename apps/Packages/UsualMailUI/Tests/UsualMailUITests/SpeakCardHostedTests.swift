import AppKit
import SwiftUI
import Testing

@testable import UsualMailKit
@testable import UsualMailUI

/// The card an answer is said in (`SpeakCard`) in windows far off screen, with a microphone the test speaks into: in a
/// composer, where its buttons have keys of their own, and in the mail window, where Reply opens it.
@MainActor
@Suite(.serialized)
struct SpeakCardHostedTests {
    /// A composer for an answer, open, in the smallest window it has or one as large as it opens in.
    @MainActor
    private final class Composer {
        let model: ComposeModel
        let listener = HeardListener()
        let server: ComposeServer
        let window: ClickedWindow
        private(set) var left = false

        init(size: CGSize = ComposeWindow.size, wait: Duration = .milliseconds(20)) async throws {
            server = ComposeServer(wait: wait)
            let store = try await server.store()
            store.serverInfo?.spokenDrafts = true
            model = ComposeModel(.reply(threadId: "thr_16"), store: store)
            model.saveDelay = .seconds(600)
            var leave = {}
            window = ClickedWindow(
                ComposeView(model: model) { leave() }
                    .environment(store)
                    .environment(\.speechListener, listener)
                    // As `ComposeWindow` has it.
                    .frame(minWidth: ComposeWindow.leastSize.width, minHeight: ComposeWindow.leastSize.height),
                width: size.width, height: size.height, own: false)
            leave = { [weak self] in self?.left = true }
            try await waitUntil("it is open") { model.phase == .writing }
            model.body = "Hi Sam, that works for me."
        }

        /// Presses the microphone in the foot, after Draft.
        func speak() async throws {
            let height = window.host.bounds.height
            try await window.click(
                ComposeView.inset + 75 + 8 + FootIcon.side / 2, height - ComposeFoot.height / 2,
                until: "it listens"
            ) { listener.isOn }
        }

        func says(_ words: String) { listener.hears(.settled(words)) }

        /// Presses a key until something came of it: the card takes its keys once it is drawn.
        func press(_ key: ClickedWindow.Key, until what: String, _ condition: () -> Bool) async throws {
            try await waitUntil("the key is taken") { (try? window.press(key)) == true }
            try await waitUntil(what, condition)
        }
    }

    // MARK: In a composer

    @Test func whatIsSaidIsWrittenOutAfterWhatStandsThere() async throws {
        let composer = try await Composer()
        defer { composer.window.close() }
        try await composer.speak()
        composer.says("a bit warmer, please")
        try await pause(.milliseconds(300))
        // Nothing goes out while they speak.
        #expect(try composer.window.press(.send) == false)
        try await composer.press(.enter, until: "the AI wrote it") { composer.model.isAsDrafted }
        #expect(composer.model.body == ComposeServer.answer(to: "thr_16"))
        #expect(composer.model.drafting.answer?.points == "Hi Sam, that works for me.\n\na bit warmer, please")
        #expect(composer.model.drafting.answer?.spoken == true)
        try await waitUntil("the microphone is off") { !composer.listener.isOn }
        // Send is back, and takes its key once they could read it.
        composer.server.advance(by: 1)
        try await composer.press(.send, until: "it goes") { composer.server.sent.count == 1 }
        #expect(composer.server.sent.map(\.body) == [ComposeServer.answer(to: "thr_16")])
    }

    @Test func spaceStopsAndGoesOn() async throws {
        let composer = try await Composer()
        defer { composer.window.close() }
        try await composer.speak()
        try await composer.press(.space, until: "it waits") { !composer.listener.isOn }
        try await composer.press(.space, until: "it listens again") { composer.listener.isOn }
        #expect(composer.listener.listened.count == 2 && composer.model.body == "Hi Sam, that works for me.")
    }

    @Test func escapeClosesTheCardAndThenTheComposer() async throws {
        let composer = try await Composer()
        defer { composer.window.close() }
        try await composer.speak()
        composer.says("no, not like that")
        try await composer.press(.escape, until: "it stops listening") { !composer.listener.isOn }
        #expect(!composer.left && composer.model.phase == .writing)
        #expect(composer.model.body == "Hi Sam, that works for me." && !composer.model.drafting.isWriting)
        try await pause(.milliseconds(300))
        try await composer.press(.escape, until: "it is closed") { composer.left }
    }

    @Test func itsWindowGoneNothingListens() async throws {
        let composer = try await Composer()
        try await composer.speak()
        composer.window.close()
        try await waitUntil("the microphone is off") { !composer.listener.isOn }
    }

    /// Sent on another device meanwhile, or gone: the card goes with the page it lay on.
    @Test func whatEndsTheMailEndsTheCard() async throws {
        let composer = try await Composer()
        defer { composer.window.close() }
        try await composer.speak()
        composer.model.phase = .gone("This draft was thrown away on another device.")
        try await waitUntil("the microphone is off") { !composer.listener.isOn }
    }

    /// The window holds the card with more words than show, six lines of them and four in the smallest, and never grows
    /// for it.
    @Test(arguments: [true, false])
    func theWindowHoldsIt(smallest: Bool) async throws {
        let size = smallest ? ComposeWindow.leastSize : ComposeWindow.size
        let tall: CGFloat = smallest ? 100 : 130
        let composer = try await Composer(size: size)
        defer { composer.window.close() }
        try await composer.speak()
        try await pause(.milliseconds(500))
        #expect(composer.window.host.bounds.size == size)
        composer.says(String(repeating: "and one more thing I would like to say about that ", count: 20))
        try await pause(.milliseconds(500))
        #expect(composer.window.host.bounds.size == size)
        // Its words scroll, and the newest are in sight.
        let words = try #require(
            composer.window.views(NSScrollView.self).first {
                ($0.documentView?.frame.height ?? 0) > $0.contentView.bounds.height + 100
            })
        let frame = composer.window.frame(of: words)
        #expect(frame.height >= tall && frame.height < tall + 30 && frame.maxY < size.height - 60, "\(frame)")
        let bottom = words.contentView.bounds.maxY
        #expect(bottom >= (words.documentView?.frame.height ?? 0) - 2, "\(bottom)")
    }

    // MARK: In a reply session

    /// Said right after the answer before went out: its strip, with Undo, stands over the card.
    @Test func theStripStandsClearOfIt() async throws {
        let server = ComposeServer()
        let store = try await server.store()
        let listener = HeardListener()
        let items = ["thr_7", "thr_16"].map { ReplySession.Item(threadId: $0, owed: false) }
        let session = ReplySession(items, store: store)
        let seen = Seen()
        let size = AnswersWindow.size
        let window = ClickedWindow(
            ReplySessionView(session: session) {}
                .environment(store).environment(\.speechListener, listener).unanimated()
                .overlayPreferenceValue(LayoutMarks.self) { marks in
                    GeometryReader { place in
                        let frames = marks.mapValues { place[$0] }
                        Color.clear.onChange(of: frames, initial: true) { seen.marks = frames }
                    }
                    .allowsHitTesting(false)
                }
                .frame(minWidth: AnswersWindow.leastSize.width, minHeight: AnswersWindow.leastSize.height),
            width: size.width, height: size.height, own: false)
        defer { window.close() }
        try await waitUntil("the first answer is there") { session.composer?.isAsDrafted == true }
        server.advance(by: 1)
        try await waitUntil("Send takes the key") { (try? window.press(.send)) == true }
        try await waitUntil("its strip shows") { (seen.marks[.strips]?.height ?? 0) > 20 }
        try await waitUntil("the next one shows") { session.item?.threadId == "thr_16" }
        let foot = size.height - ComposeFoot.height / 2
        try await window.click(ComposeView.inset + 75 + 8 + FootIcon.side / 2, foot, until: "it listens") {
            listener.isOn
        }
        try await waitUntil("the strip stands over the card") {
            guard let card = seen.marks[.speakCard], let strips = seen.marks[.strips] else { return false }
            return strips.height > 20 && strips.maxY <= card.minY && strips.maxY > card.minY - 40
        }
        #expect(window.host.bounds.size == size)
        // Closed, it comes down to the foot again.
        try await waitUntil("the key is taken") { (try? window.press(.escape)) == true }
        try await waitUntil("the strip is over the foot") {
            guard let strips = seen.marks[.strips] else { return false }
            return seen.marks[.speakCard] == nil && strips.maxY > size.height - ComposeFoot.height - 20
        }
    }

    private final class Seen {
        var marks: [LayoutMark: CGRect] = [:]
    }

    // MARK: In the mail window

    /// R listens over the open mail, whose last line can still be scrolled clear of the card; Return opens the composer
    /// with what was said.
    @Test func replyOpensItOverTheMail() async throws {
        let store = try await ComposeServer().store()
        let listener = HeardListener()
        let own = try OwnDefaults()
        let desk = ComposeDesk()
        desk.take(store)
        let spoken = SpokenReplies(desk: desk, defaults: own.defaults, hasVoiceOver: { false })
        let session = AppSession(
            credentials: MemoryCredentialStore(), databaseDirectory: nil, deviceName: "Test", listens: false)
        let window = ClickedWindow(
            MailWindow(session: session, spoken: spoken).environment(store).environment(\.speechListener, listener)
                .defaultAppStorage(own.defaults).unanimated(),
            width: 1240, height: 820, own: false)
        defer { window.close() }
        /// The room the open mail leaves at its foot.
        func room() -> CGFloat {
            window.views(NSScrollView.self).filter { $0.frame.width > 400 }.map(\.contentInsets.bottom).max() ?? 0
        }
        let keys = Keys(window)
        try await keys.press("j", until: "a mail is open") {
            try? keys.press("\r")
            return store.openThread != nil
        }
        let before = room()
        try await keys.press("r", until: "it listens") { listener.isOn }
        try await waitUntil("the mail has room under it") { room() >= before + 100 }
        // A letter meant for nobody does nothing to the mail.
        let mail = try #require(spoken.reply?.target.threadId)
        try keys.press("e")
        try await pause(.milliseconds(200))
        #expect(store.lastAction == nil && spoken.reply != nil)
        listener.hears(.settled("Friday works for me"))
        try await waitUntil("it has the words") { spoken.reply?.speaking.hasWords == true }
        try keys.press("\r")
        try await waitUntil("the card is gone") { spoken.reply == nil }
        #expect(desk.model(for: .reply(threadId: mail))?.said == Said("Friday works for me"))
        try await waitUntil("the mail has its room back") { room() == before }
        #expect(!listener.isOn)
    }

    /// Reply stands at the end of a mail, and so does whoever presses it: the last lines go up over the card as it comes
    /// and grows. Someone reading further up stays where they are.
    @Test(arguments: [true, false]) func theMailsLastLinesStayInSight(atEnd: Bool) async throws {
        var data = SampleData.bundled
        for index in data.messages.indices {
            data.messages[index].html = nil
            data.messages[index].text = (1...60).map { "Line \($0) of a long mail." }.joined(separator: "\n")
        }
        let store = try await ComposeServer().store(data)
        let listener = HeardListener()
        let own = try OwnDefaults()
        let desk = ComposeDesk()
        desk.take(store)
        let spoken = SpokenReplies(desk: desk, defaults: own.defaults, hasVoiceOver: { false })
        let session = AppSession(
            credentials: MemoryCredentialStore(), databaseDirectory: nil, deviceName: "Test", listens: false)
        let window = ClickedWindow(
            MailWindow(session: session, spoken: spoken).environment(store).environment(\.speechListener, listener)
                .defaultAppStorage(own.defaults).unanimated(),
            width: 820, height: 560, own: false)
        defer { window.close() }
        let keys = Keys(window)
        try await keys.press("j", until: "a mail is open") {
            try? keys.press("\r")
            return store.openThread != nil
        }
        func mail() -> NSScrollView? {
            window.views(NSScrollView.self).filter { $0.frame.width > 300 && $0.documentView != nil }
                .max { ($0.documentView?.frame.height ?? 0) < ($1.documentView?.frame.height ?? 0) }
        }
        /// How far under the last line of the mail the page's foot is, less the room kept there.
        func under() -> CGFloat {
            guard let mail = mail(), let document = mail.documentView else { return -1 }
            return mail.contentView.bounds.maxY - document.frame.height - mail.contentInsets.bottom
        }
        try await waitUntil("it can be scrolled") {
            guard let mail = mail(), let document = mail.documentView else { return false }
            return document.frame.height > mail.contentView.bounds.height + 60
        }
        if atEnd {
            try await keys.press(String(Character(Unicode.Scalar(NSEndFunctionKey)!)), until: "it is at its end") {
                abs(under()) < 1
            }
        }
        let (top, room) = (mail()?.contentView.bounds.minY, mail()?.contentInsets.bottom ?? 0)
        try await keys.press("r", until: "it listens") { listener.isOn }
        try await waitUntil("the mail has room under it") { (mail()?.contentInsets.bottom ?? 0) > room + 100 }
        try await pause(.milliseconds(300))
        guard atEnd else {
            #expect(mail()?.contentView.bounds.minY == top)
            return
        }
        try await waitUntil("its end is in sight") { abs(under()) < 1 }
        let less = mail()?.contentInsets.bottom ?? 0
        listener.hears(.settled(String(repeating: "and one more thing I would like to say about that ", count: 8)))
        try await waitUntil("the card has grown") { (mail()?.contentInsets.bottom ?? 0) > less + 20 }
        try await waitUntil("its end is in sight again") { abs(under()) < 1 }
    }

    /// Keys as the Mac sends them to the app, which the mail window watches for.
    @MainActor
    private final class Keys {
        private let window: ClickedWindow
        private var time = ProcessInfo.processInfo.systemUptime

        init(_ window: ClickedWindow) { self.window = window }

        func press(_ characters: String) throws {
            // SwiftUI and AppKit take events in the order of their times.
            time = max(time + 0.01, ProcessInfo.processInfo.systemUptime)
            let number = try #require(window.host.window).windowNumber
            let event = try #require(
                NSEvent.keyEvent(
                    with: .keyDown, location: .zero, modifierFlags: [], timestamp: time, windowNumber: number,
                    context: nil, characters: characters, charactersIgnoringModifiers: characters, isARepeat: false,
                    keyCode: 0))
            NSApplication.shared.sendEvent(event)
        }

        /// Until something came of it: the window listens once it is drawn.
        func press(_ characters: String, until what: String, _ condition: () -> Bool) async throws {
            for _ in 0..<20 {
                try press(characters)
                if try await holds(within: .milliseconds(500), every: .milliseconds(10), condition) { return }
            }
            try await waitUntil(what, condition)
        }
    }
}
