import Foundation

/// The sample's transport, with no server behind it: `GET /v1/search` and `POST /v1/search/ask` answered from the
/// sample (`SampleSearch`); everything else refused with `APIError.sample`, which reads as offline, in the sample's
/// words.
///
/// With `keepsActions` (the sample a person chose to look around in), the person's actions are taken as a server would
/// take them, so they stay on screen: `POST /v1/actions` answers with an applied, undoable record for each named thread
/// of the sample, and undoing, approving and rejecting answer with nothing new. The store already shows each change on
/// its own (`MailStore.act`), and with no copy from the server it keeps that change (`PendingChanges.accepted`).
/// Without it, as in previews, tests and the debug sample, every action is taken back, as offline.
struct SampleTransport: HTTPTransport {
    let data: SampleData
    var keepsActions = false

    func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        guard let url = request.url else { throw APIError.sample }
        let body: Data
        switch (request.httpMethod, url.path) {
        case ("GET", "/v1/search"):
            let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
            let parameters = Dictionary(items.map { ($0.name, $0.value ?? "") }, uniquingKeysWith: { _, last in last })
            body = try MailJSON.encoder().encode(SampleSearch(data: data).result(parameters))
        case ("POST", "/v1/search/ask"):
            let input = try MailJSON.decoder().decode(SearchAskInput.self, from: request.httpBody ?? Data())
            body = try MailJSON.encoder().encode(SampleSearch(data: data).ask(input))
        case ("POST", "/v1/actions") where keepsActions:
            let input = try MailJSON.decoder().decode(ActInput.self, from: request.httpBody ?? Data())
            body = try MailJSON.encoder().encode(ActResult(records: records(for: input)))
        case ("POST", let path) where keepsActions && Self.answersWithNothingNew(path):
            body = try MailJSON.encoder().encode(ActResult(records: []))
        default:
            throw APIError.sample
        }
        let response = HTTPURLResponse(
            url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": "application/json"])!
        return (body, response)
    }

    func stream(for request: URLRequest) async throws -> (HTTPURLResponse, AsyncThrowingStream<Data, any Error>) {
        throw APIError.sample
    }

    /// An applied, undoable record of the person's for each thread `input` names that the sample holds.
    private func records(for input: ActInput) -> [ActionRecord] {
        input.threadIds.compactMap { id in
            guard let thread = data.threads.first(where: { $0.id == id }) else { return nil }
            return ActionRecord(
                id: "act_sample_\(UUID().uuidString.lowercased())", threadId: id, inboxId: thread.inboxId,
                action: input.action,
                actor: .person(deviceId: Self.device), reason: input.reason, state: .applied, at: data.now,
                undoable: true)
        }
    }

    /// Undo (`/v1/actions/:id/undo`), approve and reject: the store's own change stands.
    private static func answersWithNothingNew(_ path: String) -> Bool {
        path == "/v1/actions/approve" || path == "/v1/actions/reject"
            || (path.hasPrefix("/v1/actions/") && path.hasSuffix("/undo"))
    }

    /// The device the sample's records name as the person's.
    static let device = "dev_sample"
}
