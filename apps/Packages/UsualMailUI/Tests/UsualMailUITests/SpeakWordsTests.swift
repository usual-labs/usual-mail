import Foundation
import Testing

@testable import UsualMailKit
@testable import UsualMailUI

/// What the card a reply is said in says (`SpeakWords`), and Settings' Replies (`RepliesWords`).
@MainActor
struct SpeakWordsTests {
    private let english = Locale(identifier: "en-US")

    @Test func itSaysWhoGetsTheReply() async throws {
        let store = try await MailStore.sample()
        let mail = try #require(store.lists.thread(id: "thr_16"))
        let sender = try #require(HomeWords.shownSender(of: mail, inbox: store.lists.inbox(id: mail.inboxId)).name)
        #expect(SpeakWords.title(.reply(threadId: "thr_16"), in: store) == "Reply to \(sender)")
        #expect(SpeakWords.title(.reply(threadId: "thr_16", all: true), in: store) == "Reply to everyone")
        #expect(SpeakWords.title(.nudge(threadId: "thr_16"), in: store) == "Nudge \(sender)")
        // A mail no list has any more.
        #expect(SpeakWords.title(.reply(threadId: "thr_gone"), in: store) == "Reply")
        #expect(SpeakWords.title(.nudge(threadId: "thr_gone"), in: store) == "Nudge")
    }

    /// Of a conversation, the one whose mail is answered, not whoever its row names.
    @Test func onAnOpenMailItIsWhoeverIsAnswered() async throws {
        let store = try await MailStore.sample()
        await store.open(threadID: "thr_16")
        let open = try #require(store.openThread)
        let answered = try #require(open.answered)
        #expect(SpeakWords.title(.reply(threadId: "thr_16"), in: store) == "Reply to \(answered.from.displayName)")
    }

    @Test func everyStateSaysWhatToDoAndNothingTwice() {
        let pauses = [Speaking.Pause.asked, .interrupted, .full, .heardNothing].map(Speaking.Phase.paused)
        let problems = [
            ListeningProblem.refused, .noMicrophone, .unsupported, .notFetched, .interrupted, .failed,
        ].map(Speaking.Phase.unable)
        for phase in [.starting, .fetching(0.4), .listening, .finishing] + pauses + problems {
            let prompt = SpeakWords.prompt(phase, language: english)
            #expect(prompt.hasSuffix("."), "\(phase)")
            let note = SpeakWords.note(phase, hasWords: false, isInTheWay: false)
            #expect(note != prompt, "\(phase)")
        }
        #expect(SpeakWords.prompt(.fetching(0), language: english) == "Getting English ready. This happens once.")
        #expect(SpeakWords.prompt(.unable(.notFetched), language: nil).hasPrefix("The language couldn't be fetched."))
    }

    @Test func whatHappensToTheVoiceIsSaidUntilThereAreWords() {
        #expect(SpeakWords.note(.listening, hasWords: false, isInTheWay: false) == SpeakWords.privacy)
        #expect(SpeakWords.note(.listening, hasWords: true, isInTheWay: false) == nil)
        #expect(SpeakWords.note(.paused(.asked), hasWords: true, isInTheWay: false) == nil)
        #expect(
            SpeakWords.note(.paused(.interrupted), hasWords: true, isInTheWay: false)
                == "It stopped listening. Press the microphone to go on.")
        #expect(SpeakWords.note(.listening, hasWords: true, isInTheWay: true) == SpeakWords.inTheWay)
    }

    /// The microphone would hear VoiceOver.
    @Test func voiceOverIsSilentWhileItListens() {
        for phase in [Speaking.Phase.starting, .listening, .finishing, .paused(.asked), .fetching(0.5)] {
            #expect(SpeakWords.news(phase, hasWords: true, language: english) == nil, "\(phase)")
        }
        #expect(SpeakWords.news(.fetching(0), hasWords: false, language: english)?.hasPrefix("Getting English") == true)
        #expect(
            SpeakWords.news(.paused(.heardNothing), hasWords: false, language: english)?.hasPrefix("Nothing was heard")
                == true)
        #expect(
            SpeakWords.news(.paused(.full), hasWords: true, language: english)
                == "That is as much as the AI takes at once.")
        #expect(SpeakWords.news(.unable(.failed), hasWords: false, language: english)?.hasPrefix("Listening") == true)
    }

    @Test func languagesGoByTheirNames() {
        #expect(SpeakWords.short(english) == "English" && SpeakWords.full(english) == "English (United States)")
        #expect(SpeakWords.short(Locale(identifier: "de-AT")) == "German")
    }

    /// What may still change is grey, whatever stands before it.
    @Test func whatMayStillChangeIsGrey() async throws {
        let listener = HeardListener()
        let speaking = Speaking(listener: listener)
        speaking.start()
        try await waitUntil("it listens") { speaking.phase == .listening }
        listener.hears(.settled("Friday works."), .unsettled(" The rate is"))
        try await waitUntil("it has the words") { speaking.hasWords && !speaking.unsettled.isEmpty }
        let runs = SpeakWords.words(speaking).runs.map { $0.range }
        let words = SpeakWords.words(speaking)
        #expect(runs.map { String(words[$0].characters) } == ["Friday works. ", "The rate is"])
        #expect(words.runs.map(\.foregroundColor) == [Theme.ink, Theme.secondary])
        listener.hears(.settled(" The rate is 90."))
        try await waitUntil("they stay") { speaking.unsettled.isEmpty }
        #expect(SpeakWords.words(speaking).runs.map(\.foregroundColor) == [Theme.ink])
        speaking.cancel()
        #expect(SpeakWords.words(speaking).characters.isEmpty)
    }

    // MARK: Settings

    @Test func settingsNamesTheModels() async throws {
        let store = try await MailStore.sample()
        let choices = [
            AiModelChoice(model: "openai/gpt-6.1-terra", name: "GPT-6.1 Terra"),
            AiModelChoice(model: "anthropic/claude-opus-5.6", name: "Claude Opus 5.6"),
        ]
        store.aiSettings = AiSettings(
            connection: .gateway(.vercel), credentialsSet: true,
            jobs: [AiJobSetting(job: .draft, defaultModel: "openai/gpt-6.1-terra", choices: choices)])
        let setup = DraftModelSetup(store: store)
        #expect(RepliesWords.name(.offered("openai/gpt-6.1-terra"), in: setup) == "GPT-6.1 Terra (default)")
        #expect(RepliesWords.name(.offered("anthropic/claude-opus-5.6"), in: setup) == "Claude Opus 5.6")
        // One the person named themselves, by its id.
        #expect(RepliesWords.name(.offered("mistral/large"), in: setup) == "mistral/large")
        #expect(RepliesWords.name(.another, in: setup) == "Another model…")
    }

    @Test func settingsListsTheirOwnLanguagesFirst() {
        let offered = ["ja-JP", "en-US", "de-DE", "en-GB"].map(Locale.init(identifier:))
        #expect(
            RepliesWords.order(offered, preferred: ["de-AT", "en-GB"]).map(\.identifier)
                == ["de-DE", "en-GB", "en-US", "ja-JP"])
        #expect(
            RepliesWords.name(ofLanguage: "", offered: offered, preferred: ["de-AT"]) == "Automatic: German (Germany)")
        #expect(RepliesWords.name(ofLanguage: "ja-JP", offered: offered) == "Japanese (Japan)")
        #expect(RepliesWords.name(ofLanguage: "", offered: []) == "Automatic")
    }
}
