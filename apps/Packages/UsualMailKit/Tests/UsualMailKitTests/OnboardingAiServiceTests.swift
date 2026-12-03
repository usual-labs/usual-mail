import Foundation
import Synchronization
import Testing

@testable import UsualMailKit

/// The first run's AI key step offers every service the server takes (since 0.2.0): in the server's order, the one it
/// holds a key for first, each with its own words before a key can be saved, and the key saved as that service's.
@MainActor
struct OnboardingAiServiceTests {
    /// The disclosure for the service asked, in core's shape, with OpenRouter's cost.
    nonisolated static func words(for query: String) -> StubReply {
        let service =
            switch query {
            case "gateway=openrouter": "OpenRouter"
            case "provider=openai": "OpenAI"
            case "provider=anthropic": "Anthropic"
            case "gateway=futuregate": "Future Gateway"
            default: "Vercel's AI Gateway"
            }
        let cost =
            query == "gateway=openrouter"
            ? #","cost":"Sorting and summarizing 1,000 messages costs roughly 20 to 50 US cents on your OpenRouter account.""#
            : ""
        return .raw(
            #"{"service":"\#(service)","destination":"Saving this key sends the mail out of your server to \#(service).","terms":"\#(service)'s own terms then apply to what it receives."\#(cost),"lead":"For each thread the AI processes, the server sends:","sent":[{"label":"Never","words":"attachments."}],"history":"It processes new mail as it arrives."}"#
        )
    }

    /// The sample server with no key yet and core's four services, plus the disclosure route by service.
    private final class Server: Sendable {
        let sample: SampleServer
        let transport: StubTransport

        init(_ change: (inout SampleData) -> Void = { _ in }) throws {
            var data = SampleData.bundled
            data.ai.credentialsSet = false
            data.ai.connection = nil
            data.ai.services = try AiServiceTests.settings(services: AiServiceTests.coreServices).services
            data.aiStatus.state = .notSetUp
            change(&data)
            let sample = SampleServer(data)
            self.sample = sample
            transport = StubTransport { request in
                if request.url?.path == "/v1/ai/disclosure" {
                    return OnboardingAiServiceTests.words(for: request.url?.query ?? "")
                }
                let (body, response) = try await sample.data(for: request)
                return StubReply(status: response.statusCode, body: body)
            }
        }

        func testLeadsTo(_ state: AiState) {
            sample.state.withLock {
                $0.data.aiStatus.state = state
                $0.data.aiStatus.version += 1
            }
        }

        var disclosuresAsked: [String] {
            transport.requests.filter { $0.url?.path == "/v1/ai/disclosure" }.map(\.pathAndQuery)
        }
    }

    private func store(_ server: Server) async -> MailStore {
        let now = SampleData.bundled.now
        let store = MailStore(
            client: APIClient(server: testServer, token: "tok_secret", transport: server.transport),
            local: try! LocalStore(), clock: { now })
        await store.refresh()
        return store
    }

    @Test func theServersServicesAreOfferedInItsOrderTheFirstChosen() async throws {
        let model = OnboardingAiKey(store: await store(try Server()))
        #expect(model.services.map(\.name) == ["Vercel's AI Gateway", "OpenRouter", "OpenAI", "Anthropic"])
        #expect(model.chosen?.connection == .gateway(.vercel))
    }

    @Test func anOlderServerOffersTheThreeOf01() async throws {
        let model = OnboardingAiKey(store: await store(try Server { $0.ai.services = nil }))
        #expect(model.services.map(\.name) == ["Vercel's AI Gateway", "OpenAI", "Anthropic"])
        #expect(model.chosen?.name == "Vercel's AI Gateway")
    }

    @Test func aKeyAlreadySetChoosesItsServiceAtTheStart() async throws {
        let server = try Server {
            $0.ai.credentialsSet = true
            $0.ai.connection = .gateway(.openrouter)
            $0.aiStatus.state = .outOfCredit
        }
        let model = OnboardingAiKey(store: await store(server))
        #expect(model.chosen?.name == "OpenRouter")
        // The held key's trouble, in OpenRouter's name, and it can be tested again.
        #expect(model.check == .done(.problem("Your OpenRouter account is out of credit. Add some, then test again.")))
        #expect(model.canTestAgain)
    }

    @Test func choosingAServiceAsksForItsWordsAndSavesItsKey() async throws {
        let server = try Server()
        let store = await store(server)
        let model = OnboardingAiKey(store: store)
        await model.loadDisclosure()
        #expect(model.canSave)

        let openrouter = try #require(model.services.first { $0.name == "OpenRouter" })
        model.choose(openrouter)
        #expect(model.chosen == openrouter)
        // Vercel's words say nothing for OpenRouter: none may be saved until its own are here.
        #expect(model.disclosure == .loading && !model.canSave)
        await model.loadDisclosure()
        guard case .loaded(let words) = model.disclosure else {
            Issue.record("Expected OpenRouter's words")
            return
        }
        #expect(words.service == "OpenRouter")
        #expect(words.costWords?.hasSuffix("on your OpenRouter account.") == true)
        #expect(
            server.disclosuresAsked == ["/v1/ai/disclosure?gateway=vercel", "/v1/ai/disclosure?gateway=openrouter"])

        server.testLeadsTo(.keyRefused)
        await model.save(key: "not-a-real-key")
        let patch = try #require(server.transport.requests.first { $0.httpMethod == "PATCH" })
        #expect(
            patch.jsonBody
                == json(#"{"credentials":{"kind":"gateway","gateway":"openrouter","apiKey":"not-a-real-key"}}"#))
        #expect(
            model.check
                == .done(
                    .problem("OpenRouter didn't accept this key. Check that you copied all of it, or make a new one.")))
        #expect(store.aiSettings?.connection == .gateway(.openrouter))
        #expect(model.canTestAgain)
    }

    @Test func eachServiceKeepsItsOwnWordsAskedOnce() async throws {
        let server = try Server()
        let model = OnboardingAiKey(store: await store(server))
        await model.loadDisclosure()
        let openai = try #require(model.services.first { $0.connection == .direct(.openai) })
        model.choose(openai)
        await model.loadDisclosure()
        let vercel = try #require(model.services.first)
        model.choose(vercel)
        // Back at once, without asking again.
        guard case .loaded(let words) = model.disclosure else {
            Issue.record("Expected Vercel's words kept")
            return
        }
        #expect(words.service == "Vercel's AI Gateway")
        await model.loadDisclosure()
        #expect(
            server.disclosuresAsked == ["/v1/ai/disclosure?gateway=vercel", "/v1/ai/disclosure?provider=openai"])
    }

    @Test func aProvidersOwnKeyIsSavedAsADirectConnection() async throws {
        let server = try Server()
        let model = OnboardingAiKey(store: await store(server))
        let anthropic = try #require(model.services.first { $0.connection == .direct(.anthropic) })
        model.choose(anthropic)
        await model.loadDisclosure()
        server.testLeadsTo(.working)
        await model.save(key: "not-a-real-key")
        #expect(model.check == .done(.works))
        let patch = try #require(server.transport.requests.first { $0.httpMethod == "PATCH" })
        #expect(
            patch.jsonBody
                == json(#"{"credentials":{"kind":"direct","provider":"anthropic","apiKey":"not-a-real-key"}}"#))
    }

    @Test func testingAgainIsOnlyForTheServiceTheServerHolds() async throws {
        let server = try Server {
            $0.ai.credentialsSet = true
            $0.ai.connection = .gateway(.vercel)
            $0.aiStatus.state = .keyRefused
        }
        let model = OnboardingAiKey(store: await store(server))
        #expect(model.canTestAgain)
        let openai = try #require(model.services.first { $0.connection == .direct(.openai) })
        model.choose(openai)
        // Vercel's refusal says nothing of an OpenAI key, which isn't on the server to test.
        #expect(model.check == .idle && !model.canTestAgain)
        model.choose(try #require(model.services.first))
        #expect(
            model.check
                == .done(.problem("Vercel didn't accept this key. Check that you copied all of it, or make a new one."))
        )
        #expect(model.canTestAgain)
    }

    @Test func aServiceTheAppDoesntKnowIsAskedForAndSavedByItsOwnName() async throws {
        let server = try Server {
            $0.ai.services = [
                AiServiceChoice(
                    connection: .gateway(.unknown("futuregate")), name: "Future Gateway", about: "one key",
                    keyUrl: "https://future.example/keys")
            ]
        }
        let model = OnboardingAiKey(store: await store(server))
        #expect(model.services.map(\.name) == ["Future Gateway"])
        await model.loadDisclosure()
        #expect(server.disclosuresAsked == ["/v1/ai/disclosure?gateway=futuregate"])
        server.testLeadsTo(.unavailable)
        await model.save(key: "not-a-real-key")
        let patch = try #require(server.transport.requests.first { $0.httpMethod == "PATCH" })
        #expect(
            patch.jsonBody
                == json(#"{"credentials":{"kind":"gateway","gateway":"futuregate","apiKey":"not-a-real-key"}}"#))
        #expect(
            model.check
                == .done(
                    .problem("Your server couldn't reach Future Gateway. Check its internet connection and try again."))
        )
    }

    @Test func aServerWithNoServiceThisAppCanSendAKeyForOffersNone() async throws {
        let server = try Server { $0.ai.services = [] }
        let model = OnboardingAiKey(store: await store(server))
        #expect(model.services.isEmpty && model.chosen == nil)
        await model.loadDisclosure()
        #expect(!model.canSave && server.disclosuresAsked.isEmpty)
    }
}
