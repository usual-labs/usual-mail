import Foundation
import Testing

@testable import UsualMailKit

/// What the person said aloud, in the composer (`ComposeModel.say`): the AI writes the answer from it, and it is never
/// lost nor sent as it was said.
@MainActor
struct SpokenAnswerTests {
    private func store(_ server: SampleServer) async throws -> MailStore {
        server.state.withLock { $0.spokenDrafts = true }
        return try await draftingStore(server)
    }

    /// The composer for an answer that starts with what was said.
    private func composer(saying words: String, _ store: MailStore) async -> ComposeModel {
        let model = ComposeModel(.reply(threadId: "thr_7"), store: store, said: Said(words))
        model.saveDelay = .seconds(3600)
        await model.open()
        return model
    }

    private func written(_ model: ComposeModel) async throws {
        try await waitUntil("the AI answered") { !model.drafting.isWriting }
    }

    @Test func theFieldGoesOnlyWhereItIsKnown() throws {
        #expect(
            try encodedJSON(DraftAskInput(threadId: "thr_1", points: "yes", spoken: true))
                == json(#"{"threadId":"thr_1","points":"yes","spoken":true}"#))
        let info = try MailJSON.decoder().decode(
            ServerInfo.self,
            from: Data(#"{"name":"usual-mail","version":"0.6.0","apiVersion":1,"spokenDrafts":true}"#.utf8))
        #expect(info.spokenDrafts == true)
    }

    @Test func itOpensWithTheirWordsAndTheAnswerTakesTheirPlace() async throws {
        let server = SampleServer()
        let gate = server.hold("POST /v1/drafts/ask")
        let model = await composer(saying: " um yes Friday, no wait, Thursday is good \n", try await store(server))
        #expect(model.body == "um yes Friday, no wait, Thursday is good")
        #expect(model.isWritingOut && model.isBeingReplaced && model.drafting.spoken)
        // Nobody gets the loose words.
        #expect(!model.canSend)
        #expect(await !model.send())
        await gate.open()
        try await written(model)
        #expect(
            server.asks == [
                DraftAskInput(
                    threadId: "thr_7", messageId: "msg_7b", points: "um yes Friday, no wait, Thursday is good",
                    spoken: true, tz: TimeZone.current.identifier)
            ])
        #expect(model.body == "Answer 1" && model.isAsDrafted && model.canSend && !model.isWritingOut)
        #expect(model.drafting.answer?.spoken == true && !model.drafting.spoken)
        // Another answer, from the same words.
        model.draftAnswer(instead: "Say no")
        try await written(model)
        #expect(server.asks.last?.points == "um yes Friday, no wait, Thursday is good\nSay no")
        #expect(server.asks.last?.spoken == true && model.body == "Answer 2")
        // Changed by hand, it is typed.
        model.body = "Answer 2, gladly"
        model.draftAnswer()
        try await written(model)
        #expect(server.asks.last?.points == "Answer 2, gladly" && server.asks.last?.spoken == nil)
        #expect(model.drafting.answer?.spoken == false)
    }

    @Test func undoBringsTheirWordsBackToBeWrittenOutAgain() async throws {
        let server = SampleServer()
        let model = await composer(saying: "yes gladly", try await store(server))
        try await written(model)
        model.undoDraft()
        #expect(model.body == "yes gladly" && model.drafting.spoken && !model.isWritingOut && model.canSend)
        // Put right by hand, they are still what was said.
        model.body = "yes gladly, both of us"
        model.draftAnswer()
        try await written(model)
        #expect(server.asks.last?.points == "yes gladly, both of us" && server.asks.last?.spoken == true)
        // Emptied, what comes next is typed.
        model.undoDraft()
        model.body = ""
        #expect(!model.drafting.spoken)
        model.body = "no"
        model.draftAnswer()
        try await written(model)
        #expect(server.asks.last?.points == "no" && server.asks.last?.spoken == nil)
    }

    @Test func saidAgainTheAnswerIsChangedAndUndoGivesTheOneBefore() async throws {
        let server = SampleServer()
        let model = await composer(saying: "yes gladly", try await store(server))
        try await written(model)
        model.say("shorter, and thank Lotte")
        #expect(model.body == "Answer 1\n\nshorter, and thank Lotte" && model.isWritingOut)
        // And more, before that is written.
        model.say("and in Dutch")
        #expect(model.body == "Answer 1\n\nshorter, and thank Lotte\n\nand in Dutch" && model.isWritingOut)
        try await written(model)
        // The one it stopped waiting for may reach the server later.
        #expect(
            server.asks.contains {
                $0.points == "Answer 1\n\nshorter, and thank Lotte\n\nand in Dutch" && $0.spoken == true
            })
        #expect(model.isAsDrafted)
        let second = model.body
        model.say("no, Friday")
        try await written(model)
        #expect(model.body != second)
        model.undoDraft()
        #expect(model.body == second && model.isAsDrafted && model.drafting.answer?.spoken == true)
        // Nothing said changes nothing.
        model.say("  \n")
        #expect(model.body == second && !model.drafting.isWriting)
    }

    @Test func withoutAnAnswerTheirWordsStay() async throws {
        let server = SampleServer()
        server.answers(with: DraftAskResult(text: "", ai: .outOfCredit, detail: "The AI account is out of credit."))
        let model = await composer(saying: "yes gladly", try await store(server))
        try await written(model)
        #expect(model.body == "yes gladly" && model.problem == "The AI account is out of credit.")
        // They read them now, and may send them so.
        #expect(!model.isWritingOut && model.canSend)
        model.draftAnswer()
        try await written(model)
        #expect(server.asks.last?.spoken == true && model.body == "Answer 2")
    }

    @Test func typedOnItGoesOutAsItStands() async throws {
        let server = SampleServer()
        let gate = server.hold("POST /v1/drafts/ask")
        let model = await composer(saying: "yes gladly", try await store(server))
        model.body += "!"
        #expect(!model.isWritingOut && model.canSend)
        await gate.open()
        try await written(model)
        #expect(model.body == "yes gladly!" && model.drafting.ready?.text == "Answer 1")
    }

    @Test func anOlderServerTakesThemAsTyped() async throws {
        let server = SampleServer()
        let model = await composer(saying: "yes gladly", try await draftingStore(server))
        try await written(model)
        #expect(server.asks.last?.points == "yes gladly" && server.asks.last?.spoken == nil)
        #expect(model.body == "Answer 1" && model.drafting.answer?.spoken == true)
    }

    @Test func whereTheAIWritesNothingTheyAreTheAnswer() async throws {
        let server = SampleServer()
        let store = try await store(server)
        store.aiStatus = nil
        let model = await composer(saying: "yes gladly", store)
        #expect(model.body == "yes gladly" && !model.drafting.isWriting && model.canSend && server.asks.isEmpty)
    }

    @Test func theyMayStandAsTheyWereSaid() async throws {
        let server = SampleServer()
        let store = try await store(server)
        let model = ComposeModel(
            .reply(threadId: "thr_7"), store: store, said: Said("yes gladly", writesOut: false))
        model.saveDelay = .seconds(3600)
        await model.open()
        #expect(model.body == "yes gladly" && !model.drafting.isWriting && model.canSend && server.asks.isEmpty)
        // Until Draft writes them out.
        model.draftAnswer()
        try await written(model)
        #expect(server.asks.last?.points == "yes gladly" && server.asks.last?.spoken == true)
    }

    /// While they spoke, the same answer was opened somewhere else.
    @Test func theyGoWhereTheAnswerIsOpen() async throws {
        let server = SampleServer()
        let store = try await store(server)
        let target = ComposeTarget.reply(threadId: "thr_7")
        #expect(!store.say(Said("yes gladly"), to: target))
        let model = await composer(saying: "yes gladly", store)
        try await written(model)
        #expect(!store.say(Said("and thanks"), to: .reply(threadId: "thr_8")) && model.body == "Answer 1")
        #expect(store.say(Said("and thanks"), to: target))
        try await written(model)
        #expect(server.asks.last?.points == "Answer 1\n\nand thanks" && model.body == "Answer 2")
        // The same draft under another name.
        #expect(await model.close())
        let draft = ComposeModel(.draft(try #require(model.draftId)), store: store)
        draft.saveDelay = .seconds(3600)
        await draft.open()
        let late = await composer(saying: "and Friday", store)
        #expect(late.phase == .elsewhere(draft.target) && draft.isWritingOut)
        try await written(draft)
        #expect(server.asks.last?.points == "Answer 2\n\nand Friday" && draft.body == "Answer 3")
        // One that is still opening takes them in once it is open.
        let gate = server.hold("POST /v1/drafts/ask")
        let opening = ComposeModel(.reply(threadId: "thr_8"), store: store)
        opening.saveDelay = .seconds(3600)
        let open = Task { await opening.open() }
        while !store.composers.all.contains(where: { $0 === opening }) { await Task.yield() }
        #expect(opening.phase == .loading && store.say(Said("yes"), to: opening.target))
        await open.value
        #expect(opening.isWritingOut && opening.body == "yes")
        await gate.open()
        try await written(opening)
        #expect(server.asks.last?.points == "yes" && opening.isAsDrafted)
    }

    /// Reply asks to be told what to say, unless there is an answer to go on with.
    @Test func whichAnswersStartWithTheVoice() async throws {
        let server = SampleServer()
        let store = try await store(server)
        #expect(store.startsSpoken(.reply(threadId: "thr_7")))
        #expect(store.startsSpoken(.reply(threadId: "thr_7", all: true)))
        #expect(store.startsSpoken(.nudge(threadId: "thr_33")))
        #expect(!store.startsSpoken(.forward(threadId: "thr_7")) && !store.startsSpoken(.new()))
        #expect(!store.startsSpoken(.draft("drf_1")))
        // One that is open, then closed with something in it, then thrown away.
        let model = await composer(saying: "yes gladly", store)
        try await written(model)
        #expect(!store.startsSpoken(.reply(threadId: "thr_7")) && store.startsSpoken(.reply(threadId: "thr_8")))
        #expect(await model.close())
        #expect(!store.startsSpoken(.reply(threadId: "thr_7", all: true)))
        let again = await composer(saying: "and thanks", store)
        #expect(again.draftId == model.draftId && again.body == "Answer 1\n\nand thanks")
        try await written(again)
        #expect(await again.discard())
        #expect(store.startsSpoken(.reply(threadId: "thr_7")))
        // An agent's draft is its own.
        let draft = Draft(
            id: "drf_agent", inboxId: "inb_harbor", threadId: "thr_7", to: [], subject: "", body: "Hi",
            createdBy: .agent(agentId: "agt_1", name: "Claude"), state: .draft, updatedAt: store.now)
        await store.keep(draft)
        #expect(store.lists.drafts(inbox: nil).contains { $0.id == "drf_agent" })
        #expect(store.startsSpoken(.reply(threadId: "thr_7")))
        // Without the AI nobody is asked to speak.
        store.aiStatus?.state = .notSetUp
        #expect(!store.startsSpoken(.reply(threadId: "thr_7")))
    }
}
