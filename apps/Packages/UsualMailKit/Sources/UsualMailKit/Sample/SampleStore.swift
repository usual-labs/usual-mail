import Foundation

extension MailStore {
    /// A store showing the sample with no server behind it, for previews, tests and the sample a person looks around
    /// in. It reads as offline (`APIError.sample`, in the sample's words); only search answers, from the sample itself
    /// (`SampleSearch`). An action shows and is then taken back, as it would be without a connection, unless
    /// `keepsActions`: then it stays, with its undo, as if a server had taken it (`SampleTransport`). Nothing of it is
    /// kept on disk: the copy is in memory.
    public static func sample(
        _ data: SampleData = .bundled, openThread: String? = nil, keepsActions: Bool = false
    ) async throws -> MailStore {
        let client = APIClient(
            server: try ServerAddress(parsing: "mail.example.com"), token: "sample",
            transport: SampleTransport(data: data, keepsActions: keepsActions))
        let now = data.now
        let store = MailStore(client: client, local: try await LocalStore.sample(data), clock: { now })
        await store.loadFromDisk()
        // Not kept on disk, so given here as a person's device would fetch them.
        store.firstSyncWindow = data.firstSync
        store.aiUsage = data.aiUsage
        store.blockedSenders = BlockedSenderList(data.blockedSenders)
        // At the sample's own moment, which doesn't move, so it stays.
        store.recentCode = data.recentCode
        store.recentLink = data.recentLink
        let pill = RecentPill(code: data.recentCode, link: data.recentLink)
        if case .link = pill { store.recentCode = nil }
        if case .code = pill { store.recentLink = nil }
        store.recentCodeEnd = pill?.endsAt
        store.isSample = true
        // Nothing to be behind: no server.
        store.mayBeBehind = false
        // Only looks: with no server, marking it read would be taken back at once.
        if let openThread { await store.open(threadID: openThread, markingRead: false) }
        return store
    }
}

/// A transport that is always offline.
struct OfflineTransport: HTTPTransport {
    func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        throw URLError(.notConnectedToInternet)
    }

    func stream(for request: URLRequest) async throws -> (HTTPURLResponse, AsyncThrowingStream<Data, any Error>) {
        throw URLError(.notConnectedToInternet)
    }
}
