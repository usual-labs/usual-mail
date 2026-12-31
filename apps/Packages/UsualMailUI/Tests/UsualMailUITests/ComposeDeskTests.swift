import Foundation
import Testing

@testable import UsualMailKit
@testable import UsualMailUI

/// The mails being written, apart from their windows: one that closes while the server can't be reached comes back
/// with its words; another server's never do.
@MainActor
struct ComposeDeskTests {
    @Test func withoutAStoreNothingIsWritten() {
        #expect(ComposeDesk().model(for: .new()) == nil)
    }

    @Test func oneThatCouldNotBeSavedComesBackWithItsWords() async throws {
        let desk = ComposeDesk()
        desk.take(try await unreachableStore())
        let target = ComposeTarget.new(inboxId: "inb_harbor")
        let model = try #require(desk.model(for: target))
        await model.open()
        model.body = "Half a thought"
        #expect(await desk.closed(model))
        let again = try #require(desk.model(for: target))
        #expect(again === model && again.body == "Half a thought")
        // Taken once: the next one asked for is new.
        let fresh = try #require(desk.model(for: target))
        #expect(fresh !== model)
    }

    @Test func anEmptyOneIsGoneWithItsWindow() async throws {
        let desk = ComposeDesk()
        desk.take(try await unreachableStore())
        let model = try #require(desk.model(for: .new(inboxId: "inb_harbor")))
        await model.open()
        #expect(await desk.closed(model) == false)
    }

    /// Closed by the window's own button, one that shows a planned mail lets go of it like any other.
    @Test func aPlannedMailOpensAgainAfterItsWindowClosed() async throws {
        let desk = ComposeDesk()
        desk.take(try await unreachableStore())
        let model = try #require(desk.model(for: .draft("drf_3")))
        await model.open()
        guard case .planned = model.phase else {
            Issue.record("drf_3 isn't planned: \(model.phase)")
            return
        }
        #expect(await desk.closed(model) == false && model.phase == .finished)
        let again = try #require(desk.model(for: .draft("drf_3")))
        await again.open()
        #expect(again !== model)
        guard case .planned = again.phase else {
            Issue.record("It says \(again.phase)")
            return
        }
    }

    @Test func anotherServerNeverGetsThem() async throws {
        let desk = ComposeDesk()
        desk.take(try await unreachableStore())
        let target = ComposeTarget.new(inboxId: "inb_harbor")
        let model = try #require(desk.model(for: target))
        await model.open()
        model.body = "Half a thought"
        let other = try await unreachableStore()
        desk.take(other)
        #expect(await desk.closed(model) == false)
        let fresh = try #require(desk.model(for: target))
        #expect(fresh.store === other)
        desk.clear()
        #expect(desk.store == nil && desk.model(for: target) == nil)
    }

    // MARK: What was said

    private let answer = ComposeTarget.reply(threadId: "thr_16")

    @Test func whatWasSaidWaitsForItsComposer() async throws {
        let desk = ComposeDesk()
        desk.take(try await unreachableStore())
        #expect(!desk.holds(answer))
        desk.say(Said("yes gladly"), to: answer)
        #expect(desk.holds(answer) && !desk.holds(.reply(threadId: "thr_7")))
        let model = try #require(desk.model(for: answer))
        #expect(model.said == Said("yes gladly") && !desk.holds(answer))
        // To one that is there already, at once.
        await model.open()
        #expect(model.body == "yes gladly")
        desk.say(Said("both of us", writesOut: false), to: answer)
        #expect(model.body == "yes gladly\n\nboth of us" && !desk.holds(answer))
    }

    @Test func oneThatComesBackTakesItIn() async throws {
        let desk = ComposeDesk()
        desk.take(try await unreachableStore())
        let model = try #require(desk.model(for: answer))
        await model.open()
        model.body = "Half a thought"
        #expect(await desk.closed(model) && desk.holds(answer))
        desk.say(Said("and the other half", writesOut: false), to: answer)
        #expect(desk.model(for: answer) === model)
        #expect(model.body == "Half a thought\n\nand the other half")
    }

    @Test func anotherServerNeverHearsIt() async throws {
        let desk = ComposeDesk()
        desk.take(try await unreachableStore())
        desk.say(Said("yes gladly"), to: answer)
        desk.take(try await unreachableStore())
        #expect(!desk.holds(answer) && desk.model(for: answer)?.said == nil)
        desk.say(Said("yes gladly"), to: .reply(threadId: "thr_7"))
        desk.clear()
        #expect(!desk.holds(.reply(threadId: "thr_7")))
    }

    @Test func itLearnsWhetherTheDeviceListens() {
        let desk = ComposeDesk()
        for problem in [ListeningProblem.refused, .unsupported, .noMicrophone] {
            desk.learn(from: .unable(problem))
            #expect(desk.cannotListen == problem)
        }
        // What may go better the next time says nothing of the device.
        desk.learn(from: .starting)
        #expect(desk.cannotListen == .noMicrophone)
        desk.learn(from: .listening)
        #expect(desk.cannotListen == nil)
        for problem in [ListeningProblem.notFetched, .interrupted, .failed] { desk.learn(from: .unable(problem)) }
        desk.learn(from: .paused(.interrupted))
        #expect(desk.cannotListen == nil)
    }

    // MARK: One by one

    private let items = [
        ReplySession.Item(threadId: "thr_7", owed: false), ReplySession.Item(threadId: "thr_16", owed: true),
    ]

    @Test func aSessionGoesOnUntilItIsOver() async throws {
        let desk = ComposeDesk()
        desk.answer(items)
        #expect(desk.session == nil)  // on no store
        desk.take(try await unreachableStore())
        desk.answer(items)
        let session = try #require(desk.session)
        session.start()
        // Asked for again, it is the same one; once its last mail is behind, a new one.
        desk.answer([items[1]])
        #expect(desk.session === session)
        try await waitUntil("it opened") { session.composer?.phase == .writing }
        await session.next()
        await session.next()
        #expect(session.item == nil)
        desk.answer([items[1]])
        #expect(desk.session !== session && desk.session?.items == [items[1]])
        // The old one's page goes only then, and takes nothing from the new one.
        #expect(await desk.closed(session) == nil && desk.session?.items == [items[1]])
        // Another server, or none, ends it.
        desk.take(try await unreachableStore())
        #expect(desk.session == nil)
        desk.answer(items)
        desk.clear()
        #expect(desk.session == nil)
    }

    @Test func anAnswerThatCouldNotBeSavedComesBackFromASession() async throws {
        let desk = ComposeDesk()
        desk.take(try await unreachableStore())
        desk.answer(items)
        let session = try #require(desk.session)
        session.start()
        try await waitUntil("it opened") { session.composer?.phase == .writing }
        session.composer?.body = "Thank you, Lotte"
        let target = try #require(await desk.closed(session))
        #expect(target == .reply(threadId: "thr_7") && desk.session == nil)
        #expect(desk.model(for: target)?.body == "Thank you, Lotte")
        // One nobody wrote in is just over.
        desk.answer(items)
        let empty = try #require(desk.session)
        empty.start()
        try await waitUntil("it opened") { empty.composer?.phase == .writing }
        #expect(await desk.closed(empty) == nil && desk.session == nil)
    }

    /// A store whose server can't be reached.
    private func unreachableStore() async throws -> MailStore {
        let client = APIClient(
            server: try ServerAddress(parsing: "mail.example.com"), token: "held", transport: DownTransport())
        let store = MailStore(
            client: client, local: try await LocalStore.sample(.bundled), clock: { SampleData.bundled.now })
        await store.loadFromDisk()
        return store
    }

    private struct DownTransport: HTTPTransport {
        func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
            throw URLError(.cannotConnectToHost)
        }

        func stream(for request: URLRequest) async throws -> (HTTPURLResponse, AsyncThrowingStream<Data, any Error>) {
            throw URLError(.cannotConnectToHost)
        }
    }
}
