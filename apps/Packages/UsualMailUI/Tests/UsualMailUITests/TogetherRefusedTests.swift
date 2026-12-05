import Foundation
import Testing
import UsualMailKit

@testable import UsualMailUI

/// An action on several threads at once (a Tasks row's check or "Not a task", from the row menu, the mail page or the
/// Tasks row) that the server refuses with its conflict, because one of the threads was trashed or removed elsewhere:
/// plain words, not the server's naming an internal id (the independent check of 2026-12-05: the row menu's had none).
@MainActor
struct TogetherRefusedTests {
    /// The server's words for a thread in the trash, as its `assertActionable` says them.
    nonisolated static let serverWords = "thr_x_internal is in the trash. Undo the trash first."

    /// A server that refuses every action with that conflict and never answers anything else.
    private struct RefusingTransport: HTTPTransport {
        func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
            if request.httpMethod == "POST", let url = request.url, url.path == "/v1/actions" {
                let body = Data(#"{"error":{"code":"conflict","message":"\#(TogetherRefusedTests.serverWords)"}}"#.utf8)
                let response = try #require(
                    HTTPURLResponse(
                        url: url, statusCode: 409, httpVersion: nil, headerFields: ["Content-Type": "application/json"])
                )
                return (body, response)
            }
            try await Task.sleep(for: .seconds(600))
            throw URLError(.timedOut)
        }

        func stream(for request: URLRequest) async throws -> (HTTPURLResponse, AsyncThrowingStream<Data, any Error>) {
            try await Task.sleep(for: .seconds(600))
            throw URLError(.timedOut)
        }
    }

    private func refusingStore() async throws -> MailStore {
        let data = SampleData.bundled
        let client = APIClient(
            server: try ServerAddress(parsing: "mail.example.com"), token: "refusing", transport: RefusingTransport())
        let now = data.now
        let store = MailStore(client: client, local: try await LocalStore.sample(data), clock: { now })
        await store.loadFromDisk()
        return store
    }

    @Test func aRowsActionRefusedBecauseOneMailChangedSaysSoPlainly() async throws {
        let store = try await refusingStore()
        // The check-up's row, from the row menu or the mail page: plain words for "Not a task" and for the check.
        await store.perform(.notTask, together: ["thr_25", "thr_20"])
        #expect(store.problem?.message == "Couldn't change them: one of these mails changed. Try again.")
        await store.perform(.done, together: ["thr_25", "thr_20"])
        #expect(store.problem?.message == "Couldn't archive: one of these mails changed. Try again.")
        // Both put back.
        #expect(store.lists.thread(id: "thr_25")?.task != nil)
        // One mail alone keeps the server's own words, as any action.
        await store.perform(.notTask, together: ["thr_25"])
        #expect(store.problem?.message == Self.serverWords)
    }
}
