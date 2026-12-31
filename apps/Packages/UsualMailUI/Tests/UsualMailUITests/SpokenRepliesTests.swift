import SwiftUI
import Testing

@testable import UsualMailKit
@testable import UsualMailUI

/// What Reply does in a mail window (`SpokenReplies`): it listens first where it can, and the composer then opens with
/// what was said; everywhere else the composer opens at once.
@MainActor
struct SpokenRepliesTests {
    /// A window's replies, by a microphone the test speaks into, and the composers they opened.
    @MainActor
    private final class Window {
        let store: MailStore
        let desk = ComposeDesk()
        let own: OwnDefaults
        let listener: HeardListener
        let spoken: SpokenReplies
        private(set) var opened: [ComposeTarget] = []

        init(_ listener: HeardListener = HeardListener(), voiceOver: Bool = false) async throws {
            (self.listener, own) = (listener, try OwnDefaults())
            store = try await ComposeServer().store()
            desk.take(store)
            spoken = SpokenReplies(desk: desk, defaults: own.defaults, hasVoiceOver: { voiceOver })
        }

        func reply(_ target: ComposeTarget) {
            spoken.ask(target, in: store, by: listener) { self.opened.append($0) }
        }

        var phase: Speaking.Phase? { spoken.reply?.speaking.phase }

        /// Presses Reply, and says `words` once it listens.
        func reply(_ target: ComposeTarget, saying words: String) async throws {
            reply(target)
            try await waitUntil("it listens") { phase == .listening }
            try await say(words)
        }

        func say(_ words: String) async throws {
            let before = spoken.reply?.speaking.words
            listener.hears(.settled(words))
            try await waitUntil("it has the words") { spoken.reply?.speaking.words != before }
        }
    }

    private let target = ComposeTarget.reply(threadId: "thr_16")
    private let other = ComposeTarget.reply(threadId: "thr_7")

    // MARK: Listening, or not

    @Test func replyListensAndTheComposerOpensWithWhatWasSaid() async throws {
        let window = try await Window()
        try await window.reply(target, saying: "Friday works for me.")
        #expect(window.opened.isEmpty && window.listener.isOn)
        window.spoken.write()
        try await waitUntil("its composer opens") { window.opened == [target] }
        #expect(window.spoken.reply == nil)
        try await waitUntil("the microphone is off") { !window.listener.isOn }
        let model = try #require(window.desk.model(for: target))
        #expect(model.said == Said("Friday works for me.", writesOut: true))
        // Once: the next composer for that mail knows nothing of it.
        #expect(window.desk.model(for: target)?.said == nil)
    }

    @Test func replyToEveryoneListensToo() async throws {
        let window = try await Window()
        window.reply(.reply(threadId: "thr_16", all: true))
        #expect(window.spoken.reply?.target.kind == .replyAll && window.opened.isEmpty)
    }

    @Test func whatIsNoAnswerOpensAtOnce() async throws {
        let window = try await Window()
        window.reply(.new())
        window.reply(.forward(threadId: "thr_16"))
        #expect(window.spoken.reply == nil && window.opened.count == 2)
        #expect(window.listener.listened.isEmpty)
    }

    @Test func turnedOffItOpensAtOnce() async throws {
        let window = try await Window()
        window.own.defaults.set(false, forKey: SpokenReplies.key)
        window.reply(target)
        #expect(window.spoken.reply == nil && window.opened == [target])
        window.own.defaults.set(true, forKey: SpokenReplies.key)
        window.reply(target)
        #expect(window.spoken.reply != nil && window.opened == [target])
    }

    @Test func aServerWhoseAIWritesNoAnswersOpensAtOnce() async throws {
        let window = try await Window()
        window.store.serverInfo?.drafting = nil
        window.reply(target)
        #expect(window.spoken.reply == nil && window.opened == [target])
    }

    @Test func aBegunAnswerOpensAtOnce() async throws {
        let window = try await Window()
        window.desk.say(Said("yes", writesOut: false), to: target)
        window.reply(target)
        #expect(window.spoken.reply == nil && window.opened == [target])
        // One that is open is brought to the front.
        let model = try #require(window.desk.model(for: other))
        await model.open()
        window.reply(other)
        #expect(window.spoken.reply == nil && window.opened == [target, other])
        withExtendedLifetime(model) {}
    }

    @Test func onceTheMicrophoneIsRefusedItOpensAtOnce() async throws {
        let window = try await Window(HeardListener(.refused))
        window.reply(target)
        try await waitUntil("it says so") { window.phase == .unable(.refused) }
        // The card tells the desk (`SpeakCard`).
        window.desk.learn(from: .unable(.refused))
        // Return types then, as the dark button does.
        window.spoken.done()
        #expect(window.spoken.reply == nil && window.opened == [target])
        #expect(window.desk.model(for: target)?.said == nil)
        window.reply(other)
        #expect(window.spoken.reply == nil && window.opened == [target, other])
    }

    @Test func itKnowsOfARefusalBeforeTheFirstReply() async throws {
        let refused = try await Window(HeardListener(.refused))
        await refused.spoken.getReady(for: refused.store, by: refused.listener)
        #expect(refused.desk.cannotListen == .refused)
        let allowed = try await Window()
        await allowed.spoken.getReady(for: allowed.store, by: allowed.listener)
        #expect(allowed.desk.cannotListen == nil)
        // Where replies are typed, nobody looks.
        let off = try await Window(HeardListener(.refused))
        off.own.defaults.set(false, forKey: SpokenReplies.key)
        await off.spoken.getReady(for: off.store, by: off.listener)
        #expect(off.desk.cannotListen == nil)
    }

    /// Outside the apps' windows nobody listens.
    @Test func withoutTheAppsMicrophoneItSaysSo() async throws {
        let window = try await Window()
        window.spoken.ask(target, in: window.store, by: EnvironmentValues().speechListener) { _ in }
        try await waitUntil("it says so") { window.phase == .unable(.unsupported) }
    }

    @Test func withVoiceOverItWaitsForItsButton() async throws {
        let window = try await Window(voiceOver: true)
        window.reply(target)
        #expect(window.phase == .paused(.asked))
        try await waitUntil("it knows its language") { window.spoken.reply?.speaking.language != nil }
        #expect(window.listener.listened.isEmpty)
        window.spoken.reply?.speaking.toggle()
        try await waitUntil("it listens") { window.phase == .listening }
        window.spoken.reply?.speaking.toggle()
        #expect(window.phase == .paused(.asked))
    }

    @Test func itListensToTheLanguageOfTheirChoice() async throws {
        let window = try await Window()
        window.own.defaults.set("de-DE", forKey: SpokenLanguage.key)
        window.reply(target)
        try await waitUntil("it listens") { window.phase == .listening }
        #expect(window.listener.listened == ["de-DE"])
    }

    // MARK: Done, or not

    @Test func typedInsteadItOpensWithTheWordsAsTheyWereSaid() async throws {
        let window = try await Window()
        try await window.reply(target, saying: "Friday works")
        window.spoken.type()
        try await waitUntil("its composer opens") { window.opened == [target] }
        #expect(window.desk.model(for: target)?.said == Said("Friday works", writesOut: false))
        // With nothing said, at once and empty.
        window.reply(other)
        window.spoken.type()
        #expect(window.opened == [target, other] && window.spoken.reply == nil)
        #expect(window.desk.model(for: other)?.said == nil)
    }

    @Test func withNothingHeardTheCardStays() async throws {
        let window = try await Window()
        window.reply(target)
        try await waitUntil("it listens") { window.phase == .listening }
        window.spoken.done()
        try await waitUntil("it says so") { window.phase == .paused(.heardNothing) }
        #expect(window.opened.isEmpty)
        // Reply again, and it goes on.
        window.reply(target)
        try await waitUntil("it listens again") { window.phase == .listening }
        try await window.say("yes")
        window.spoken.done()
        try await waitUntil("its composer opens") { window.opened == [target] }
    }

    @Test func closedItForgetsWhatWasSaid() async throws {
        let window = try await Window()
        try await window.reply(target, saying: "Friday works")
        window.spoken.close()
        #expect(window.spoken.reply == nil && window.opened.isEmpty)
        try await waitUntil("the microphone is off") { !window.listener.isOn }
        #expect(!window.desk.holds(target))
        // Closed while the last words are written down, it doesn't open after all.
        try await window.reply(target, saying: "Friday works")
        window.spoken.write()
        window.spoken.close()
        try await pause(.milliseconds(100))
        #expect(window.opened.isEmpty && !window.desk.holds(target))
    }

    @Test func itsCardGoneNothingListens() async throws {
        let window = try await Window()
        try await window.reply(target, saying: "Friday works")
        let first = try #require(window.spoken.reply?.speaking)
        window.spoken.cardGone(first)
        #expect(window.spoken.reply == nil)
        try await waitUntil("the microphone is off") { !window.listener.isOn }
        // An old card on its way out takes nothing from the new one.
        window.reply(other)
        window.spoken.cardGone(first)
        #expect(window.spoken.reply?.target == other)
    }

    // MARK: Another mail

    @Test func replyToAnotherMailTakesItsPlaceUntilSomethingIsSaid() async throws {
        let window = try await Window()
        window.reply(target)
        try await waitUntil("it listens") { window.phase == .listening }
        window.reply(other)
        #expect(window.spoken.reply?.target == other && !window.spoken.isInTheWay)
        try await waitUntil("it listens to that one") { window.phase == .listening }
        try await window.say("Friday works")
        // What was said is only thrown away by the person.
        window.reply(target)
        #expect(window.spoken.reply?.target == other && window.spoken.isInTheWay)
        #expect(window.spoken.reply?.speaking.words == "Friday works" && window.opened.isEmpty)
        window.spoken.close()
        #expect(!window.spoken.isInTheWay)
        window.reply(target)
        #expect(window.spoken.reply?.target == target)
    }

    @Test func aComposerThatOpensMeanwhilePausesIt() async throws {
        let window = try await Window()
        try await window.reply(target, saying: "Friday works")
        let new = ComposeTarget.new()
        window.reply(new)
        #expect(window.opened == [new] && window.phase == .paused(.asked))
        // Its words are still there to go on with.
        window.reply(target)
        try await waitUntil("it listens again") { window.phase == .listening }
        #expect(window.spoken.reply?.speaking.words == "Friday works")
    }
}
