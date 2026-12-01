import Foundation
import Testing

@testable import UsualMailKit

/// The newest one-time code for the code pill (`core/src/codes.ts`): `GET /v1/codes/recent` at the start of each
/// refresh and `code.changed`, shown until five minutes after its mail arrived by the server's clock; a server older
/// than 0.1.6 shows none and no problem.
@MainActor
struct RecentCodeTests {
    let sample = SampleData.bundled

    /// A code whose mail arrived `ago` before the sample's moment.
    func code(_ value: String = "482 913", ago: TimeInterval = 60, letIn: Bool = true) -> RecentCode {
        RecentCode(
            code: value, letIn: letIn, name: "Lumen Bank", domain: "lumen.example", threadId: "thr_15",
            inboxId: "inb_northwind", receivedAt: sample.now.addingTimeInterval(-ago))
    }

    @Test func theEventAndTheRouteDecodeAsCoreHasThem() async throws {
        let event = try MailJSON.decoder().decode(
            MailEvent.self,
            from: Data(
                #"""
                {"type":"code.changed","code":{"code":"482 913","name":"","domain":"quillpad.example",
                 "threadId":"thr_15","inboxId":"inb_northwind","receivedAt":"2026-11-16T09:28:00Z"},
                 "now":"2026-11-16T09:30:00Z"}
                """#.utf8))
        #expect(event == .codeChanged(sample.recentCode, now: sample.now))
        #expect(event.type == "code.changed")
        let none = try MailJSON.decoder().decode(
            MailEvent.self, from: Data(#"{"type":"code.changed","code":null,"now":"2026-11-16T09:30:00Z"}"#.utf8))
        #expect(none == .codeChanged(nil, now: sample.now))
        #expect(try MailJSON.decoder().decode(MailEvent.self, from: MailJSON.encoder().encode(event)) == event)

        let transport = StubTransport { _ in .json(RecentCodeAnswer(code: self.sample.recentCode, now: self.sample.now))
        }
        let client = APIClient(server: testServer, token: "tok_1", transport: transport)
        let answer = try await client.recentCode()
        #expect(answer.code == sample.recentCode && answer.now == sample.now)
        #expect(transport.lastRequest?.httpMethod == "GET")
        #expect(transport.lastRequest?.pathAndQuery == "/v1/codes/recent")
    }

    @Test func whoItIsFromIsTheNameWithTheDomainOrTheDomainAlone() {
        #expect(code().from == "Lumen Bank · lumen.example")
        #expect(sample.recentCode?.from == "quillpad.example")
    }

    @Test func aStrangersCodeShowsTheDomainAloneWhateverNameTheServerSent() throws {
        // As the link pill (the re-check of 2026-12-01): a stranger signing as "WhatsApp" is only its domain.
        #expect(code(letIn: false).from == "lumen.example")
        #expect(code(letIn: false).shownName == nil && code().shownName == "Lumen Bank")
        // An older server sends no `letIn`: the sender counts as not let in.
        let older = try MailJSON.decoder().decode(
            RecentCode.self,
            from: Data(
                #"""
                {"code":"482 913","name":"WhatsApp","domain":"attacker.example","threadId":"thr_15",
                 "inboxId":"inb_northwind","receivedAt":"2026-11-16T09:28:00Z"}
                """#.utf8))
        #expect(!older.letIn && older.from == "attacker.example")
        let newer = try MailJSON.decoder().decode(
            RecentCode.self,
            from: Data(
                #"""
                {"code":"482 913","letIn":true,"name":"Lumen Bank","domain":"lumen.example","threadId":"thr_15",
                 "inboxId":"inb_northwind","receivedAt":"2026-11-16T09:28:00Z"}
                """#.utf8))
        #expect(newer.letIn && newer.from == "Lumen Bank · lumen.example")
        #expect(try MailJSON.decoder().decode(RecentCode.self, from: MailJSON.encoder().encode(newer)) == newer)
    }

    @Test func theSampleHasOneToShow() async throws {
        #expect(sample.recentCode?.code == "482 913" && sample.recentCode?.threadId == "thr_15")
        let store = try await MailStore.sample()
        #expect(store.recentCode == sample.recentCode)
        #expect(store.recentCodeEnd == sample.recentCode?.endsAt)
    }

    @Test func aRefreshShowsTheServersCode() async throws {
        let server = SampleServer()
        server.state.withLock { $0.recentCode = code() }
        let store = try await makeStore(server)
        await store.refresh()
        try await waitUntil("the code shows") { store.recentCode == code() }
        #expect(store.recentCodeEnd == code().endsAt, "the sample server's clock is the store's")
        // Gone at the server: gone here at the next refresh.
        server.state.withLock { $0.recentCode = nil }
        await store.refresh()
        try await waitUntil("the code goes") { store.recentCode == nil && store.recentCodeEnd == nil }
    }

    @Test func theCodeDoesntWaitForTheLists() async throws {
        let server = SampleServer()
        server.state.withLock { $0.recentCode = code() }
        let store = try await makeStore(server)
        let lists = server.hold("GET /v1/inboxes")
        let refreshing = Task { await store.refresh() }
        try await waitUntil("the code shows while the lists are still on their way") { store.recentCode == code() }
        #expect(!server.hasAnswered("GET /v1/inboxes"))
        await lists.open()
        await refreshing.value
    }

    @Test func aServerWithoutTheRouteShowsNoCodeAndNoProblem() async throws {
        let server = SampleServer()
        server.failOnce("GET /v1/codes/recent", with: .error("not_found", "No such route", status: 404))
        let store = try await makeStore(server)
        await store.refresh()
        try await waitUntil("the code is asked for") { server.hasAnswered("GET /v1/codes/recent") }
        try await Task.sleep(for: .milliseconds(50))
        #expect(store.recentCode == nil && store.problem == nil)
    }

    @Test func anEventShowsItAtOnceAndWinsOverAFetchItOvertook() async throws {
        let server = SampleServer()
        server.state.withLock { $0.recentCode = code("111 222", ago: 120) }
        let store = try await makeStore(server)
        let gate = server.hold("GET /v1/codes/recent")
        await store.refresh()
        try await waitUntil("the code is asked for") {
            server.requests.contains { $0.url?.path == "/v1/codes/recent" }
        }
        await store.receive(.codeChanged(code("333 444"), now: sample.now))
        #expect(store.recentCode?.code == "333 444")
        await gate.open()
        try await waitUntil("the older answer arrives") { server.hasAnswered("GET /v1/codes/recent") }
        try await Task.sleep(for: .milliseconds(50))
        #expect(store.recentCode?.code == "333 444", "the older answer doesn't replace it")
        await store.receive(.codeChanged(nil, now: sample.now))
        #expect(store.recentCode == nil)
    }

    @Test func itEndsFiveMinutesAfterItsMailArrived() async throws {
        let store = try await makeStore(SampleServer())
        // Already over: never shown.
        await store.receive(.codeChanged(code(ago: RecentCode.shownFor), now: sample.now))
        #expect(store.recentCode == nil)
        // A fraction of a second left: shown, then gone.
        await store.receive(.codeChanged(code(ago: RecentCode.shownFor - 0.3), now: sample.now))
        #expect(store.recentCode != nil)
        try await waitUntil("the code ends") { store.recentCode == nil && store.recentCodeEnd == nil }
    }

    @Test func aDeviceClockThatIsOffStillShowsItsFiveMinutes() async throws {
        // This device is six minutes ahead of the server: by its own clock the code would be over already.
        let store = try await makeStore(SampleServer())
        let serverNow = sample.now.addingTimeInterval(-6 * 60)
        let late = RecentCode(
            code: "482 913", name: "", domain: "lumen.example", threadId: "thr_15", inboxId: "inb_northwind",
            receivedAt: serverNow.addingTimeInterval(-60))
        await store.receive(.codeChanged(late, now: serverNow))
        #expect(store.recentCode == late)
        #expect(store.recentCodeEnd == late.endsAt.addingTimeInterval(6 * 60))
        // Without the server's time, its own clock decides.
        await store.receive(.codeChanged(late, now: nil))
        #expect(store.recentCode == nil)
    }
}
