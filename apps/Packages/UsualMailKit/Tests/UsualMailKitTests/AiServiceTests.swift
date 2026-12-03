import Foundation
import Testing

@testable import UsualMailKit

/// The services a key can be for (docs/contract-ai.md, "Jobs and settings"): OpenRouter as a gateway, the server's list
/// with its settings and an older server's three, what a person may open, and the disclosure's cost.
struct AiServiceTests {
    /// core's `AI_SERVICE_CHOICES` as `GET /v1/ai` sends them since 0.2.0.
    static let coreServices = #"""
        [{"connection":{"kind":"gateway","gateway":"vercel"},"name":"Vercel's AI Gateway","about":"one key reaches several companies' models","keyUrl":"https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai-gateway%2Fapi-keys&title=AI+Gateway+API+Keys"},
         {"connection":{"kind":"gateway","gateway":"openrouter"},"name":"OpenRouter","about":"one key reaches several companies' models","keyUrl":"https://openrouter.ai/keys"},
         {"connection":{"kind":"direct","provider":"openai"},"name":"OpenAI","about":"OpenAI's own key","keyUrl":"https://platform.openai.com/api-keys"},
         {"connection":{"kind":"direct","provider":"anthropic"},"name":"Anthropic","about":"Anthropic's own key","keyUrl":"https://platform.claude.com/settings/keys"}]
        """#

    static func settings(services: String?, connection: String? = nil) throws -> AiSettings {
        var fields = [#""credentialsSet":false"#, #""jobs":[]"#, #""paused":false"#, #""version":3"#]
        if let services { fields.append(#""services":\#(services)"#) }
        if let connection { fields.append(#""connection":\#(connection)"#) }
        return try MailJSON.decoder().decode(AiSettings.self, from: Data("{\(fields.joined(separator: ","))}".utf8))
    }

    @Test func openRouterIsAGatewayAndAnOlderAppKeepsAnyOtherWhole() throws {
        let openrouter = try MailJSON.decoder().decode(
            AiConnection.self, from: Data(#"{"kind":"gateway","gateway":"openrouter"}"#.utf8))
        #expect(openrouter == .gateway(.openrouter))
        #expect(openrouter.serviceName == "OpenRouter" && openrouter.company == "OpenRouter")
        let later = try MailJSON.decoder().decode(
            AiConnection.self, from: Data(#"{"kind":"gateway","gateway":"futuregate"}"#.utf8))
        #expect(later == .gateway(.unknown("futuregate")))
        #expect(later.serviceName == nil && later.company == nil)
        #expect(try encodedJSON(later) == json(#"{"kind":"gateway","gateway":"futuregate"}"#))
        // A key for OpenRouter goes as core's `AiCredentials`.
        let patch = AiSettingsPatch(credentials: .set(AiCredentials(.gateway(.openrouter), apiKey: "not-a-real-key")))
        #expect(
            try encodedJSON(patch)
                == json(#"{"credentials":{"kind":"gateway","gateway":"openrouter","apiKey":"not-a-real-key"}}"#))
    }

    @Test func theServersServicesComeInItsOrderAndAnOlderServerTakesTheThreeOf01() throws {
        let newer = try Self.settings(services: Self.coreServices)
        #expect(newer.offeredServices.map(\.name) == ["Vercel's AI Gateway", "OpenRouter", "OpenAI", "Anthropic"])
        #expect(newer.services?.count == 4)
        // Written back as it came, with the rest of the settings (the copy on disk keeps them).
        let again = try MailJSON.decoder().decode(AiSettings.self, from: MailJSON.encoder().encode(newer))
        #expect(again == newer)

        let older = try Self.settings(services: nil)
        #expect(older.services == nil)
        #expect(older.offeredServices.map(\.name) == ["Vercel's AI Gateway", "OpenAI", "Anthropic"])
        #expect(
            older.offeredServices.map(\.connection) == [.gateway(.vercel), .direct(.openai), .direct(.anthropic)])
        #expect(try !String(decoding: MailJSON.encoder().encode(older), as: UTF8.self).contains("services"))
    }

    @Test func aServiceThisAppDoesntKnowIsOfferedByItsOwnNameUnlessItsKindIsNew() throws {
        let settings = try Self.settings(
            services: #"""
                [{"connection":{"kind":"gateway","gateway":"futuregate"},"name":"Future Gateway","about":"one key","keyUrl":"https://future.example/keys"},
                 {"connection":{"kind":"signin","provider":"someone"},"name":"Sign in","about":"no key","keyUrl":"https://someone.example"}]
                """#)
        #expect(settings.offeredServices.map(\.name) == ["Future Gateway"])
        let future = try #require(settings.offeredServices.first)
        #expect(future.company == "Future Gateway")
        #expect(settings.service(.gateway(.unknown("futuregate")))?.name == "Future Gateway")
        #expect(settings.services?.count == 2, "both kept, one offered")
    }

    @Test func onlyAnHTTPSKeyPageWithAHostOpens() {
        func page(_ address: String) -> URL? {
            AiServiceChoice(connection: .gateway(.openrouter), name: "OpenRouter", about: "", keyUrl: address).keyPage
        }
        #expect(page("https://openrouter.ai/keys")?.host == "openrouter.ai")
        #expect(page("HTTPS://openrouter.ai/keys") != nil)
        for refused in [
            "http://openrouter.ai/keys", "javascript:alert(1)", "mailto:keys@openrouter.example", "https:///keys",
            "https://someone:secret@openrouter.ai/keys", "file:///etc/passwd", "openrouter.ai/keys", "",
        ] {
            #expect(page(refused) == nil, "\(refused)")
        }
        // Core's pages for the three of 0.1 all open.
        #expect(AiServiceChoice.olderServer.allSatisfy { $0.keyPage != nil })
    }

    @Test func theDisclosureIsAskedForOpenRouterAndCarriesItsCost() async throws {
        let transport = StubTransport { _ in
            .raw(
                #"{"service":"OpenRouter","destination":"Saving this key sends the mail.","terms":"OpenRouter's own terms then apply to what it receives.","cost":"With the models the server chooses, sorting and summarizing 1,000 messages costs roughly 20 to 50 US cents on your OpenRouter account, at the prices of December 2026. Your account there shows what it really costs.","lead":"For each thread:","sent":[],"history":"New mail first."}"#
            )
        }
        let client = APIClient(server: testServer, token: "tok_secret", transport: transport)
        let words = try await client.aiDisclosure(for: .gateway(.openrouter))
        #expect(transport.lastRequest?.pathAndQuery == "/v1/ai/disclosure?gateway=openrouter")
        #expect(words.costWords?.hasPrefix("With the models the server chooses") == true)
        _ = try await client.aiDisclosure(for: .direct(.openai))
        #expect(transport.lastRequest?.pathAndQuery == "/v1/ai/disclosure?provider=openai")
    }

    @Test func aDisclosureWithoutACostShowsNoneForIt() throws {
        let older = try MailJSON.decoder().decode(
            AiDisclosure.self,
            from: Data(#"{"service":"x","destination":"d","terms":"t","lead":"l","sent":[],"history":"h"}"#.utf8))
        #expect(older.cost == nil && older.costWords == nil)
        let blank = AiDisclosure(
            service: "x", destination: "d", terms: "t", cost: "  ", lead: "", sent: [], history: "")
        #expect(blank.costWords == nil)
    }

    /// core/src/ai-words.ts, found from this file: apps/Packages/UsualMailKit/Tests/UsualMailKitTests/.
    static let coreWords = SampleFreshnessTests.coreSample
        .deletingLastPathComponent()  // fixtures
        .deletingLastPathComponent()  // core
        .appending(path: "src/ai-words.ts")

    @Test func theNamesAndTheThreeOf01AreCoresWordForWord() throws {
        let source = try String(contentsOf: Self.coreWords, encoding: .utf8)
        for (key, name) in [
            ("vercel", AiConnection.gateway(.vercel).serviceName),
            ("openrouter", AiConnection.gateway(.openrouter).serviceName),
            ("openai", AiConnection.direct(.openai).serviceName),
            ("anthropic", AiConnection.direct(.anthropic).serviceName),
        ] {
            let name = try #require(name)
            #expect(source.contains(#"\#(key): "\#(name)""#), "AI_SERVICE_NAMES.\(key)")
        }
        for service in AiServiceChoice.olderServer {
            #expect(source.contains(#"about: "\#(service.about)""#), "\(service.name)'s about")
            #expect(source.contains(#"keyUrl: "\#(service.keyUrl)""#), "\(service.name)'s key page")
        }
        // And the list the server sends is core's, in its order.
        let core = try Self.settings(services: Self.coreServices)
        for service in try #require(core.services) {
            #expect(source.contains(#"keyUrl: "\#(service.keyUrl)""#))
        }
    }
}
