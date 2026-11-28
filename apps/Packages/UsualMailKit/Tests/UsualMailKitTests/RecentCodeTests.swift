import Foundation
import Testing

@testable import UsualMailKit

/// The newest one-time code for the code pill (`core/src/codes.ts`): `GET /v1/codes/recent` at each refresh and
/// `code.changed`, shown until five minutes after its mail arrived; a server older than 0.1.6 shows none and no problem.
@MainActor
struct RecentCodeTests {
    let sample = SampleData.bundled

    /// A code whose mail arrived `ago` before the sample's moment.
    func code(_ value: String = "482 913", ago: TimeInterval = 60) -> RecentCode {
        RecentCode(
            code: value, name: "Quillpad", threadId: "thr_15", inboxId: "inb_northwind",
            receivedAt: sample.now.addingTimeInterval(-ago))
    }

    @Test func theEventAndTheRouteDecodeAsCoreHasThem() async throws {
        let event = try MailJSON.decoder().decode(
            MailEvent.self,
            from: Data(
                #"""
                {"type":"code.changed","code":{"code":"482 913","name":"Quillpad","threadId":"thr_15",
                 "inboxId":"inb_northwind","receivedAt":"2026-11-16T09:28:00Z"}}
                """#.utf8))
        #expect(event == .codeChanged(sample.recentCode))
        #expect(event.type == "code.changed")
        let none = try MailJSON.decoder().decode(
            MailEvent.self, from: Data(#"{"type":"code.changed","code":null}"#.utf8))
        #expect(none == .codeChanged(nil))
        #expect(try MailJSON.decoder().decode(MailEvent.self, from: MailJSON.encoder().encode(event)) == event)

        let transport = StubTransport { _ in .json(RecentCodeAnswer(code: self.sample.recentCode)) }
        let client = APIClient(server: testServer, token: "tok_1", transport: transport)
        #expect(try await client.recentCode() == sample.recentCode)
        #expect(transport.lastRequest?.httpMethod == "GET")
        #expect(transport.lastRequest?.pathAndQuery == "/v1/codes/recent")
    }

    @Test func theSampleHasOneToShow() async throws {
        #expect(sample.recentCode?.code == "482 913" && sample.recentCode?.threadId == "thr_15")
        let store = try await MailStore.sample()
        #expect(store.recentCode == sample.recentCode)
    }

    @Test func aRefreshShowsTheServersCode() async throws {
        let server = SampleServer()
        server.state.withLock { $0.recentCode = code() }
        let store = try await makeStore(server)
        await store.refresh()
        #expect(store.recentCode == code())
        // Gone at the server: gone here at the next refresh.
        server.state.withLock { $0.recentCode = nil }
        await store.refresh()
        #expect(store.recentCode == nil)
    }

    @Test func aServerWithoutTheRouteShowsNoCodeAndNoProblem() async throws {
        let server = SampleServer()
        server.failOnce("GET /v1/codes/recent", with: .error("not_found", "No such route", status: 404))
        let store = try await makeStore(server)
        await store.refresh()
        #expect(store.recentCode == nil && store.problem == nil)
    }

    @Test func anEventShowsItAtOnceAndWinsOverAFetchItOvertook() async throws {
        let server = SampleServer()
        server.state.withLock { $0.recentCode = code("111 222", ago: 120) }
        let store = try await makeStore(server)
        let gate = server.hold("GET /v1/codes/recent")
        let refreshing = Task { await store.refresh() }
        try await waitUntil("the code is asked for") {
            server.requests.contains { $0.url?.path == "/v1/codes/recent" }
        }
        await store.receive(.codeChanged(code("333 444")))
        #expect(store.recentCode?.code == "333 444")
        await gate.open()
        await refreshing.value
        #expect(store.recentCode?.code == "333 444", "the older answer doesn't replace it")
        await store.receive(.codeChanged(nil))
        #expect(store.recentCode == nil)
    }

    @Test func itEndsFiveMinutesAfterItsMailArrived() async throws {
        let store = try await makeStore(SampleServer())
        // Already over: never shown.
        await store.receive(.codeChanged(code(ago: RecentCode.shownFor)))
        #expect(store.recentCode == nil)
        // A fraction of a second left: shown, then gone.
        await store.receive(.codeChanged(code(ago: RecentCode.shownFor - 0.3)))
        #expect(store.recentCode != nil)
        try await waitUntil("the code ends") { store.recentCode == nil }
    }
}
