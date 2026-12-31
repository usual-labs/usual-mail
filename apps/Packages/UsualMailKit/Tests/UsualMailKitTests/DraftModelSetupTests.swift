import Foundation
import Testing

@testable import UsualMailKit

/// Settings' model for the person's answers (`DraftModelSetup`): one the server offers or any other, tried out by the
/// server before it answers, and the default left to the server.
@MainActor
struct DraftModelSetupTests {
    private let terra = "openai/gpt-6.1-terra"
    private let opus = "anthropic/claude-opus-5.6"

    /// Settings on a server that offers models.
    private func setup(_ server: SampleServer) async throws -> (DraftModelSetup, MailStore) {
        let settings = AiSettings(
            connection: .gateway(.vercel), credentialsSet: true,
            jobs: [
                AiJobSetting(job: .categorize, defaultModel: "liquid/d1.2"),
                AiJobSetting(
                    job: .draft, defaultModel: terra,
                    choices: [
                        AiModelChoice(model: terra, name: "GPT-6.1 Terra"),
                        AiModelChoice(model: opus, name: "Claude Opus 5.6"),
                    ]),
            ],
            // Newer than the sample's.
            version: 6)
        server.state.withLock { $0.data.ai = settings }
        let store = try await makeStore(server)
        await store.loadFromDisk()
        store.aiSettings = settings
        return (DraftModelSetup(store: store), store)
    }

    @Test func itStartsOnTheServersDefault() async throws {
        let (setup, _) = try await setup(SampleServer())
        #expect(setup.model == terra && setup.trying == nil && setup.refusal == nil)
        #expect(setup.choices.map(\.model) == [terra, opus])
    }

    @Test func choosingOneSendsItAndTheDefaultIsNull() async throws {
        let server = SampleServer()
        let (setup, store) = try await setup(server)
        await setup.choose(opus)
        let request = try #require(server.requests.last)
        #expect(request.httpMethod == "PATCH" && request.pathAndQuery == "/v1/ai")
        #expect(request.jsonBody == json(#"{"models":{"draft":"anthropic/claude-opus-5.6"}}"#))
        #expect(setup.model == opus && store.aiSettings?.job(.draft)?.model == opus)
        // The one it is on already asks for nothing.
        let sent = server.requests.count
        await setup.choose(opus)
        #expect(server.requests.count == sent)
        // Back to the server's own, which a later server may change.
        await setup.choose(terra)
        #expect(server.requests.last?.jsonBody == json(#"{"models":{"draft":null}}"#))
        #expect(setup.model == terra && store.aiSettings?.job(.draft)?.model == nil)
    }

    @Test func anyOtherModelMayBeNamed() async throws {
        let server = SampleServer()
        let (setup, _) = try await setup(server)
        await setup.choose("  mistral/large \n")
        #expect(server.requests.last?.jsonBody == json(#"{"models":{"draft":"mistral/large"}}"#))
        // It stands among the choices, by its id.
        #expect(setup.model == "mistral/large")
        #expect(setup.choices.map(\.name) == ["GPT-6.1 Terra", "Claude Opus 5.6", "mistral/large"])
        let sent = server.requests.count
        await setup.choose("  ")
        #expect(server.requests.count == sent)
    }

    @Test func whileItIsTriedOutItShowsAndNoOtherIsTaken() async throws {
        let server = SampleServer()
        let (setup, _) = try await setup(server)
        let gate = server.hold("PATCH /v1/ai")
        let choosing = Task { await setup.choose(opus) }
        try await waitUntil("it is tried out") { setup.trying == self.opus }
        #expect(setup.model == opus && setup.setting?.effectiveModel == terra)
        await setup.choose("mistral/large")
        #expect(setup.trying == opus)
        await gate.open()
        await choosing.value
        #expect(setup.trying == nil && setup.model == opus)
        #expect(server.requests.count { $0.httpMethod == "PATCH" } == 1)
    }

    @Test func aRefusalIsSaidHereAndNothingChanges() async throws {
        let server = SampleServer()
        let (setup, store) = try await setup(server)
        server.failOnce("PATCH /v1/ai", with: .error("invalid", "There is no such model.", status: 400))
        await setup.choose("nobody/knows")
        #expect(setup.refusal == "There is no such model." && store.problem == nil)
        #expect(setup.model == terra)
        // The next one that goes through takes the words away.
        await setup.choose(opus)
        #expect(setup.refusal == nil && setup.model == opus)
    }

    @Test func aServerThatOffersNoneHasNothingToChoose() async throws {
        let server = SampleServer()
        let (setup, store) = try await setup(server)
        store.aiSettings?.jobs = [AiJobSetting(job: .draft, defaultModel: "anthropic/claude-sonnet-5.6")]
        #expect(setup.setting == nil && setup.model.isEmpty && setup.choices.isEmpty)
        let sent = server.requests.count
        await setup.choose(opus)
        #expect(server.requests.count == sent)
    }
}
