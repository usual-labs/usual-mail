import Foundation
import Testing

@testable import UsualMailKit

/// An answer said aloud, up to its words (`Speaking`): what shows while the person speaks, pausing, what goes wrong, the
/// language, and how much it takes. The microphone is a test's own (`FakeListener`).
@MainActor
struct SpeakingTests {
    /// One that listens.
    private func speaking(
        _ listener: FakeListener, language: String = "en-US", limit: Int = DraftAskInput.maxPoints
    ) async throws -> Speaking {
        let speaking = Speaking(listener: listener, language: language, limit: limit)
        let times = listener.listened.count
        speaking.start()
        try await waitUntil("it listens") { listener.listened.count > times }
        listener.hears(.listening)
        try await waitUntil("the microphone is on") { speaking.phase == .listening }
        return speaking
    }

    private func says(_ words: String, _ listener: FakeListener, _ speaking: Speaking) async throws {
        listener.hears(.settled(words))
        try await waitUntil("it wrote down \(words)") { speaking.words.hasSuffix(words.trimmed) }
    }

    @Test func theWordsShowAsTheyAreSaidAndSettle() async throws {
        let listener = FakeListener { $0.last = [.settled(" and thank them.")] }
        let speaking = try await speaking(listener)
        #expect(speaking.language?.tag == "en-US" && speaking.languages.count == 4 && !speaking.hasWords)
        listener.hears(.level(0.4), .unsettled("Tell"), .unsettled("Tell them yes"))
        try await waitUntil("the words show") { speaking.words == "Tell them yes" }
        #expect(speaking.settled.isEmpty && speaking.levels == [0.4])
        listener.hears(.settled("Tell them, yes."), .unsettled(" Fri"))
        try await waitUntil("they settle") { speaking.settled == "Tell them, yes." }
        try await waitUntil("the next ones show") { speaking.words == "Tell them, yes. Fri" }
        // Done: the last words still come.
        listener.hears(.settled(" Friday"))
        #expect(await speaking.finish() == "Tell them, yes. Friday and thank them.")
        #expect(listener.state.withLock { $0.finishes } == 1 && speaking.levels.isEmpty)
    }

    @Test func piecesAreJoinedAsTheLanguageWritesThem() async throws {
        let listener = FakeListener()
        let speaking = try await speaking(listener)
        listener.hears(.settled("Yes."), .settled("On Friday"), .settled(" at ten"))
        try await waitUntil("they are joined") { speaking.words == "Yes. On Friday at ten" }
        let japanese = FakeListener()
        let other = try await self.speaking(japanese, language: "ja-JP")
        japanese.hears(.settled("はい。"), .settled("金曜日"))
        try await waitUntil("they are joined") { other.words == "はい。金曜日" }
    }

    @Test func pausedItKeepsTheWordsAndGoesOnAfterThem() async throws {
        let listener = FakeListener { $0.last = [.settled(" on Friday.")] }
        let speaking = try await speaking(listener)
        try await says("Yes", listener, speaking)
        speaking.pause()
        #expect(speaking.phase == .paused(.asked) && !speaking.isOn)
        // Going on at once, the last words of before come first, and nothing was interrupted.
        listener.state.withLock { $0.last = [] }
        speaking.start()
        #expect(speaking.phase == .starting)
        try await waitUntil("it listens again") { listener.listened.count == 2 }
        listener.hears(.listening, .settled("Thanks."))
        try await waitUntil("it goes on") { speaking.words == "Yes on Friday. Thanks." }
        #expect(speaking.phase == .listening)
        // Pressed twice, it listens once.
        speaking.start()
        #expect(await speaking.finish() == "Yes on Friday. Thanks." && listener.listened.count == 2)
    }

    @Test func doneWhilePausedTheWordsAreThere() async throws {
        let listener = FakeListener()
        let speaking = try await speaking(listener)
        try await says("Yes", listener, speaking)
        speaking.pause()
        #expect(await speaking.finish() == "Yes")
    }

    @Test func nothingSaidIsNoAnswerAndItWaits() async throws {
        let listener = FakeListener { $0.last = [.unsettled("  ")] }
        let speaking = try await speaking(listener)
        #expect(await speaking.finish() == nil)
        #expect(speaking.phase == .paused(.heardNothing))
        speaking.start()
        try await waitUntil("it listens again") { listener.listened.count == 2 }
    }

    @Test func theMicrophoneIsAskedForOnce() async throws {
        let listener = FakeListener { $0.permission = .notAsked }
        _ = try await speaking(listener)
        #expect(listener.state.withLock { $0.asks } == 1)

        let refusing = FakeListener {
            $0.permission = .notAsked
            $0.allows = false
        }
        let speaking = Speaking(listener: refusing)
        speaking.start()
        try await waitUntil("it says so") { speaking.phase == .unable(.refused) }
        #expect(refusing.listened.isEmpty)
        #expect(await speaking.finish() == nil)
        #expect(speaking.phase == .unable(.refused))
    }

    @Test func whatStopsItIsSaidUnlessThereAreWords() async throws {
        for problem in [ListeningProblem.noMicrophone, .notFetched, .failed] {
            let listener = FakeListener()
            let speaking = try await speaking(listener)
            listener.breaks(problem)
            try await waitUntil("it says so") { speaking.phase == .unable(problem) }
            // Another try.
            speaking.start()
            try await waitUntil("it listens again") { listener.listened.count == 2 }
            listener.hears(.listening, .unsettled("Yes"))
            try await waitUntil("it hears") { speaking.hasWords }
            listener.breaks(problem)
            try await waitUntil("it is paused") { speaking.phase == .paused(.interrupted) }
            #expect(speaking.settled == "Yes" && speaking.levels.isEmpty)
        }
        // A call: nothing is wrong.
        let listener = FakeListener()
        let speaking = try await speaking(listener)
        listener.breaks(.interrupted)
        try await waitUntil("it is paused") { speaking.phase == .paused(.interrupted) }
        // No language at all.
        let deaf = Speaking(listener: FakeListener { $0.languages = [] })
        deaf.start()
        try await waitUntil("it says so") { deaf.phase == .unable(.unsupported) }
    }

    @Test func aLanguageIsFetchedFirst() async throws {
        let listener = FakeListener()
        let speaking = Speaking(listener: listener)
        speaking.start()
        try await waitUntil("it listens") { !listener.listened.isEmpty }
        listener.hears(.fetching(0), .fetching(0.5))
        try await waitUntil("it says how far") { speaking.phase == .fetching(0.5) }
        #expect(speaking.isOn)
        listener.hears(.listening)
        try await waitUntil("it listens") { speaking.phase == .listening }
    }

    @Test func inAnotherLanguageItStartsAfresh() async throws {
        let listener = FakeListener()
        let speaking = try await speaking(listener)
        try await says("Yah gern", listener, speaking)
        speaking.listen(to: Locale(identifier: "en-US"))
        #expect(speaking.hasWords)  // the same one
        speaking.listen(to: Locale(identifier: "de-DE"))
        #expect(!speaking.hasWords && speaking.phase == .starting && speaking.language?.tag == "de-DE")
        try await waitUntil("it listens") { listener.listened == ["en-US", "de-DE"] }
        try await waitUntil("the first microphone is off") { listener.state.withLock { $0.drops } == 1 }
        listener.hears(.listening, .settled("Ja, gern"))
        try await waitUntil("it hears") { speaking.words == "Ja, gern" }
        #expect(await speaking.finish() == "Ja, gern")
    }

    @Test func closedItIsOffAndForgetsTheWords() async throws {
        let listener = FakeListener()
        let speaking = try await speaking(listener)
        try await says("Yes", listener, speaking)
        async let words = speaking.finish()
        speaking.cancel()
        #expect(await words == nil && !speaking.hasWords)
        let other = FakeListener()
        let left = try await self.speaking(other)
        left.cancel()
        try await waitUntil("the microphone is off") { other.state.withLock { $0.drops } == 1 }
        other.hears(.settled("Yes"))
        try await Task.sleep(for: .milliseconds(20))
        #expect(!left.hasWords && !left.isOn)
    }

    @Test func itWaitsForTheLastWordsOnlySoLong() async throws {
        let listener = FakeListener { $0.last = nil }
        let speaking = try await speaking(listener)
        speaking.patience = .milliseconds(20)
        try await says("Yes", listener, speaking)
        listener.hears(.unsettled("please"))
        try await waitUntil("it hears") { speaking.words == "Yes please" }
        #expect(await speaking.finish() == "Yes please")
    }

    @Test func itTakesAsMuchAsTheAIDoes() async throws {
        let listener = FakeListener { $0.last = [.settled(" two three")] }
        let speaking = try await speaking(listener, limit: 12)
        listener.hears(.settled("one two one"))
        try await waitUntil("it hears") { speaking.hasWords }
        #expect(speaking.phase == .listening)
        listener.hears(.unsettled(" t"))
        try await waitUntil("it is full") { speaking.phase == .paused(.full) }
        // No going on, and no half word.
        #expect(await speaking.finish() == "one two one")
        speaking.pause()
        #expect(speaking.words.utf16.count > 12)
    }

    @Test func itWaitsForSomeoneWhoHearsTheScreenRead() async throws {
        let listener = FakeListener()
        let speaking = Speaking(listener: listener, language: "de-DE")
        speaking.wait()
        try await waitUntil("the language is known") { speaking.language?.tag == "de-DE" }
        #expect(speaking.phase == .paused(.asked) && listener.listened.isEmpty)
        speaking.start()
        try await waitUntil("it listens") { listener.listened == ["de-DE"] }
    }

    @Test func onlyTheLastMomentsAreLoud() async throws {
        let listener = FakeListener()
        let speaking = try await speaking(listener)
        for moment in 0..<(Speaking.moments + 5) { listener.hears(.level(Float(moment))) }
        try await waitUntil("it heard them") { speaking.levels.last == Float(Speaking.moments + 4) }
        #expect(speaking.levels.count == Speaking.moments && speaking.levels.first == 5)
    }
}

extension String {
    fileprivate var trimmed: String { trimmingCharacters(in: .whitespaces) }
}

struct SpokenLanguageTests {
    private let offered = [
        "de-AT", "de-DE", "en-GB", "en-US", "en-ZA", "es-CL", "es-ES", "fr-FR", "pt-BR", "pt-PT", "zh-CN", "zh-TW",
    ].map(Locale.init(identifier:))

    private func pick(_ chosen: String, _ preferred: String...) -> String? {
        SpokenLanguage.pick(chosen, preferred: preferred, offered: offered)?.tag
    }

    @Test func theirChoiceElseTheDevices() {
        #expect(pick("de-AT", "en-GB") == "de-AT")
        #expect(pick("", "en-GB", "de-DE") == "en-GB")
        // English in Germany, or with no country: as most speak it.
        #expect(pick("", "en-DE") == "en-US" && pick("", "en") == "en-US" && pick("", "de") == "de-DE")
        #expect(pick("", "pt") == "pt-BR" && pick("", "es-AR") == "es-ES" && pick("", "zh-Hans-CN") == "zh-CN")
        // One nobody writes down here: the person's next, else English.
        #expect(pick("", "fa-IR", "fr-FR") == "fr-FR" && pick("", "fa-IR") == "en-US" && pick("fa-IR") == "en-US")
        #expect(SpokenLanguage.pick("", preferred: ["fa"], offered: [Locale(identifier: "ko-KR")])?.tag == "ko-KR")
        #expect(SpokenLanguage.pick("en-US", offered: []) == nil)
    }

    @Test func theLikelyOnesComeFirst() {
        let likely = SpokenLanguage.likely(["en-DE", "en-US", "de-DE", "fa-IR"], offered: offered)
        #expect(likely.map(\.tag) == ["en-US", "de-DE"])
    }
}
