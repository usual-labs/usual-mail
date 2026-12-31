import Foundation
import Synchronization

@testable import UsualMailKit

/// A small stand-in for the server, holding the sample's state and answering the routes a `MailStore` and pairing use,
/// following docs/contract.md (fifth revision): every change to an inbox, a thread, a record, a draft or a rule raises
/// its version; the lists are Home, the categories, stacks, waiting and screening, none with a trashed thread and none
/// but screening with a screened one; actions answer with the threads they named; `categorize` sets who decided, and
/// its undo makes the person the decider; `allow_sender` lets in every screened thread of the sender in that inbox;
/// Handled holds rules', agents' and the AI's records, carries trashed threads and leaves silent records out unless
/// asked (and with `attentionOnly` gives what needs a look); a sent draft without a note isn't kept; a paused inbox
/// answers `conflict` to sending, files and syncs; drafts, held sends and their files are in `SampleServer+Sending`;
/// actions are in `SampleServer+Actions`; new credentials make an inbox `connecting`; a wrong pairing code is
/// `unauthorized`; the sample's sender pictures are drawn PNGs (`SampleServer+Avatars`); `block_sender` adds the sender
/// to the blocked senders, and unsubscribing answers a request (`SampleServer+Senders`); rules are in
/// `SampleServer+Rules`, the person's agents in `SampleServer+Agents`. The counts and the AI's status are the state's
/// own (tests change them); a settings patch is kept, and its key never comes back. Tests can make one route fail once,
/// hold every answer back until a gate opens, hand out a teach prompt, make sending fail or carry a note, or make the
/// provider refuse new credentials.
final class SampleServer: HTTPTransport {
    struct State {
        var data: SampleData
        var nextID = 100
        /// "POST /v1/actions" → the replies to give instead, one after another; nil lets a request through.
        var failures: [String: [StubReply?]] = [:]
        var teach: TeachPrompt?
        var before: [String: ThreadPlacement] = [:]
        /// Whether it is a server since 0.4.0: what one call did to several threads is a batch, undone together, a
        /// sender has a page (`SampleServer+Senders`), and a rule says how much mail it is for and sorts it
        /// (`SampleServer+Rules`).
        var bulk = false
        /// Who had chosen a thread's category before a record in a batch, for its undo.
        var chosenBefore: [String: (by: CategorySource?, actor: Doer?)] = [:]
        /// Domains at which anybody can have an address, such as a mail provider's.
        var anyonesDomains: Set<String> = []
        /// Whether a sender was blocked before a record let them in or blocked them, for its undo.
        var blockedBefore: [String: Bool] = [:]
        /// Threads something else changed since the last action, which its undo leaves as they are.
        var changedSince: Set<String> = []
        var pairingCode = "ABCD-1234"
        /// The owner's password, and what `GET /v1/info` says of the owner (`SampleServer+Owner.swift`).
        var ownerPassword: String?
        var ownerInfo: OwnerInfo?
        /// What `GET /v1/info` says the server connects; nil sends no list, as a server before 0.2.0.
        var providers: [ProviderKind]?
        /// The set-up code a claim from another computer takes (`SampleServer+Owner.swift`).
        var setupCode = "SETUP-CODE-1234"
        /// "POST /v1/actions" → a gate that route's answers wait for.
        var holds: [String: Gate] = [:]
        /// Like `holds`, but the answer is worked out first and waits afterwards, so it arrives stale.
        var lateHolds: [String: Gate] = [:]
        /// "GET /v1/drafts" for every request answered so far, in order.
        var answered: [String] = []
        /// Like `holds`: what became of the next answers to a route on their way to the device (`loseAnswer`).
        var lost: [String: [URLError.Code]] = [:]
        /// The drafts that were sent and are gone.
        var sentDrafts: Set<String> = []
        /// Set to make sending refuse, with this reason.
        var sendRefusal: String?
        /// Set to make a send that works carry this note.
        var sendNote: String?
        /// The people `GET /v1/people` picks from (`SampleServer+Sending`).
        var people: [Person] = []
        /// The most a mail's files may weigh, as `GET /v1/info` says.
        var maxFilesBytes = 25_000_000
        /// Whether `GET /v1/info` says the AI writes answers, what it was asked, and what it answers, in order; a plain
        /// numbered answer once these run out.
        var drafting = false
        /// Whether it is a server since 0.6.0, which is told that an answer was said aloud.
        var spokenDrafts = false
        var draftAsks: [DraftAskInput] = []
        var draftAnswers: [DraftAskResult] = []
        /// Whether it says the AI translates mail, what it was asked, by message, and what it answers.
        var translating = false
        var translateAsks: [String: [String?]] = [:]
        var translations: [String: Translation] = [:]
        /// What it answered last, by thread.
        var drafted: [String: String] = [:]
        /// The bytes of the files put on drafts, by file.
        var uploads: [String: Data] = [:]
        /// The event streams the next connections to `GET /v1/events` get, in order; with none left a connection fails.
        var streams: [StreamFeed] = []
        /// How many connections to `GET /v1/events` have been tried.
        var streamTries = 0
        /// A gate connections to `GET /v1/events` wait for before they are answered.
        var streamGate: Gate?
        /// Set to make the provider refuse new credentials, with these words.
        var credentialsRefusal: String?
        /// Set to make the provider name this address for new credentials.
        var credentialsAddress: String?
        /// The last credentials an inbox was given, as sent.
        var credentials: [String: JSONValue] = [:]
        /// The last AI settings patch, as sent.
        var aiPatch: JSONValue?
        var revoked: [String] = []
        /// A sender picture's id → the reply to give instead of the sample's drawn picture.
        var avatarReplies: [String: StubReply] = [:]
        /// The newest unsubscribe asked per sender (`SampleServer+Senders`).
        var unsubscribes: [SenderKey: Unsubscribe] = [:]
        /// What testing a new browser agent's key finds.
        var browserAgentTest = BrowserAgentSettings(service: .browserUse, state: .working)
        /// What `GET /v1/codes/recent` answers: none unless a test gives one.
        var recentCode: RecentCode?
        var recentLink: RecentLink?
        /// Alerts and this phone's registration (`SampleServer+Alerts`).
        var alerts = AlertState()
        /// The person's agents (`SampleServer+Agents`).
        var agents = AgentState()
    }

    let state: Mutex<State>
    private let recorded = Mutex<[URLRequest]>([])
    private let gate: Gate?

    init(_ data: SampleData = .bundled, gate: Gate? = nil, bulk: Bool = false) {
        state = Mutex(State(data: data, bulk: bulk))
        self.gate = gate
    }

    var requests: [URLRequest] { recorded.withLock { $0 } }

    func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        recorded.withLock { $0.append(request) }
        let reply = try await handle(request)
        if reply.status == StubReply.noConnection.status { throw URLError(.notConnectedToInternet) }
        let key = "\(request.httpMethod ?? "GET") \(request.url!.path)"
        let late = state.withLock { state in
            state.answered.append(key)
            return state.lateHolds[key]
        }
        if let late { await late.wait() }
        let lost = state.withLock { state -> URLError.Code? in
            guard let code = state.lost[key]?.first else { return nil }
            state.lost[key]?.removeFirst()
            return code
        }
        if let lost { throw URLError(lost) }
        let response = HTTPURLResponse(
            url: request.url!, statusCode: reply.status, httpVersion: "HTTP/1.1", headerFields: reply.headers)!
        return (reply.body, response)
    }

    func stream(for request: URLRequest) async throws -> (HTTPURLResponse, AsyncThrowingStream<Data, any Error>) {
        let gate = state.withLock { state -> Gate? in
            state.streamTries += 1
            return state.streamGate
        }
        if let gate { await gate.wait() }
        try Task.checkCancellation()
        let feed = state.withLock { state -> StreamFeed? in
            state.streams.isEmpty ? nil : state.streams.removeFirst()
        }
        guard let feed else { throw URLError(.cannotConnectToHost) }
        let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: nil)!
        return (response, feed.stream)
    }

    /// Gives the next connections to `GET /v1/events` these streams, in order.
    func script(_ feeds: StreamFeed...) {
        state.withLock { $0.streams += feeds }
    }

    var streamTries: Int { state.withLock { $0.streamTries } }

    /// Makes connections to `GET /v1/events` wait until the returned gate opens.
    func holdStreams() -> Gate {
        let gate = Gate()
        state.withLock { $0.streamGate = gate }
        return gate
    }

    /// How many times `route` has been answered.
    func answers(_ route: String) -> Int {
        state.withLock { $0.answered.filter { $0 == route }.count }
    }

    func client(token: String? = "tok_secret") -> APIClient {
        APIClient(server: testServer, token: token, transport: self)
    }

    /// Makes answers to `route` wait until the returned gate opens.
    func hold(_ route: String) -> Gate {
        let gate = Gate()
        state.withLock { $0.holds[route] = gate }
        return gate
    }

    /// Works out answers to `route` at once but holds them back until the returned gate opens, so they arrive stale.
    func holdAnswer(_ route: String) -> Gate {
        let gate = Gate()
        state.withLock { $0.lateHolds[route] = gate }
        return gate
    }

    /// The next answers to `route` go out at once; one that `holdAnswer` holds back already stays held.
    func holdNoMore(_ route: String) {
        state.withLock { $0.lateHolds[route] = nil }
    }

    func hasAnswered(_ route: String) -> Bool {
        state.withLock { $0.answered.contains(route) }
    }

    /// Does what the next request to `route` asks, `times` over, and loses the answer: the device hears that the
    /// connection broke (`code`).
    func loseAnswer(_ route: String, times: Int = 1, _ code: URLError.Code = .networkConnectionLost) {
        state.withLock { $0.lost[route, default: []] += Array(repeating: code, count: times) }
    }

    /// Answers one request to `route` with `reply` instead, the first `passed` ones as usual.
    func failOnce(_ route: String, with reply: StubReply, after passed: Int = 0) {
        state.withLock { $0.failures[route] = Array(repeating: nil, count: passed) + [reply] }
    }

    var data: SampleData { state.withLock { $0.data } }

    func thread(_ id: String) -> MailThread? { data.threads.first { $0.id == id } }

    /// Changes a thread as the server would (raising its version) and returns the new copy, for events.
    func change(_ id: String, _ change: (inout MailThread) -> Void) -> MailThread {
        state.withLock { state in
            let index = state.data.threads.firstIndex { $0.id == id }!
            change(&state.data.threads[index])
            state.data.threads[index].version += 1
            return state.data.threads[index]
        }
    }

    private func handle(_ request: URLRequest) async throws -> StubReply {
        if let gate { await gate.wait() }
        let method = request.httpMethod ?? "GET"
        let url = request.url!
        let parts = url.path.split(separator: "/").map { $0.removingPercentEncoding ?? String($0) }
        let key = "\(method) \(url.path)"
        if let hold = state.withLock({ $0.holds[key] }) { await hold.wait() }
        let failure = state.withLock { state -> StubReply? in
            guard let next = state.failures[key]?.first else { return nil }
            state.failures[key]?.removeFirst()
            return next
        }
        if let failure { return failure }
        let query = Dictionary(
            (URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []).map {
                ($0.name, $0.value ?? "")
            },
            uniquingKeysWith: { _, last in last })
        let body = request.httpBody ?? Data()

        // Matches "GET v1/threads/:id" against this request; the `:` parts come back in order.
        func route(_ template: String) -> [String]? {
            let pieces = template.split(separator: " ")
            guard pieces[0] == method else { return nil }
            let expected = pieces[1].split(separator: "/")
            guard expected.count == parts.count else { return nil }
            var values: [String] = []
            for (want, got) in zip(expected, parts) {
                if want.hasPrefix(":") { values.append(got) } else if want != got { return nil }
            }
            return values
        }

        if let reply = try sendingReply(method: method, parts: parts, query: query, request: request) { return reply }
        if let reply = try agentsReply(method: method, parts: parts, query: query, body: body) { return reply }
        if route("GET v1/codes/recent") != nil {
            let (code, link) = state.withLock { ($0.recentCode, $0.recentLink) }
            return .json(RecentCodeAnswer(code: code, link: link, now: data.now))
        } else if route("GET v1/info") != nil {
            let (owner, providers, most, alerts, drafting, spokenDrafts, translating, bulk, agents) = state.withLock {
                (
                    $0.ownerInfo, $0.providers, $0.maxFilesBytes, $0.alerts.raises, $0.drafting, $0.spokenDrafts,
                    $0.translating, $0.bulk, $0.agents.info
                )
            }
            return .json(
                ServerInfo(
                    name: "usual-mail", version: bulk ? "0.4.0" : "0.1.0", apiVersion: 1, owner: owner,
                    providers: providers,
                    sending: SendingInfo(maxFilesBytes: most), alerts: alerts ? true : nil,
                    drafting: drafting ? true : nil, spokenDrafts: spokenDrafts ? true : nil,
                    translating: translating ? true : nil,
                    senderMail: bulk ? true : nil, ruleMatches: bulk ? true : nil,
                    agents: agents, papers: bulk ? true : nil))
        } else if let reply = try ownerReply(method: method, parts: parts, body: body) {
            return reply
        } else if let reply = try sendersReply(method: method, parts: parts, query: query, body: body) {
            return reply
        } else if let reply = try rulesReply(method: method, parts: parts, query: query, body: body) {
            return reply
        } else if let reply = try alertsReply(method: method, parts: parts, body: body) {
            return reply
        } else if let reply = try connectReply(method: method, parts: parts, body: body) {
            return reply
        } else if route("POST v1/pair") != nil {
            let input = try MailJSON.decoder().decode(PairInput.self, from: body)
            guard input.code == state.withLock({ $0.pairingCode }) else {
                return .error("unauthorized", "That code is wrong, used or expired.", status: 401)
            }
            let device = Device(id: "dev_test", name: input.name, kind: .person, createdAt: data.now)
            return .json(["token": "tok_secret", "device": try encodedJSON(device)] as JSONValue)
        } else if let id = route("DELETE v1/devices/:id")?.first {
            state.withLock { $0.revoked.append(id) }
            return .noContent
        } else if route("GET v1/me") != nil {
            return .json(Device(id: "dev_test", name: "Test Mac", kind: .person, createdAt: data.now))
        } else if route("GET v1/inboxes") != nil {
            return .json(data.inboxes)
        } else if let id = route("POST v1/inboxes/:id/sync")?.first {
            if paused(id) {
                return .error("conflict", "This inbox is paused, so it doesn't sync. Resume it first.", status: 409)
            }
            return data.inboxes.contains { $0.id == id } ? .noContent : .error("not_found", "No inbox", status: 404)
        } else if let id = route("PATCH v1/inboxes/:id")?.first {
            let patch = try MailJSON.decoder().decode(InboxPatch.self, from: body)
            if patch.credentials != nil, let refusal = state.withLock({ $0.credentialsRefusal }) {
                return .error(
                    "provider_error", "The mailbox didn't accept the new credentials: \(refusal)", status: 502)
            }
            if let named = state.withLock({ $0.credentialsAddress }),
                let inbox = data.inboxes.first(where: { $0.id == id }),
                patch.credentials != nil, named != inbox.address
            {
                return .error("invalid", "These credentials are for \(named), not \(inbox.address)", status: 400)
            }
            guard let inbox = updateInbox(id, patch) else { return .error("not_found", "No inbox", status: 404) }
            return .json(inbox)
        } else if route("GET v1/papers") != nil, state.withLock(\.bulk) {
            return .json(SamplePapers(data: data).page(query))
        } else if route("GET v1/home") != nil {
            return .json(page(home(query), query))
        } else if let name = route("GET v1/categories/:category")?.first {
            let category = Category(rawValue: name)
            guard category.isKnown else { return .error("invalid", "No category \(name)", status: 400) }
            return .json(page(listed(threads(query) { $0.category == category && !$0.screened && !$0.done }), query))
        } else if let name = route("GET v1/stacks/:stack")?.first {
            let stack = Stack(rawValue: name)
            guard stack.isKnown else { return .error("invalid", "No stack \(name)", status: 400) }
            return .json(page(listed(threads(query) { $0.stack == stack && !$0.screened }), query))
        } else if route("GET v1/waiting") != nil {
            let waiting = threads(query) { $0.isWaiting(at: data.now) && !$0.done && !$0.screened && !$0.trashed }
            return .json(page(waiting.sorted { ($0.comeBackAt!, $0.id) < ($1.comeBackAt!, $1.id) }, query))
        } else if route("GET v1/tasks") != nil, data.counts.all.tasks != nil {
            // Only a server with Tasks, which counts them; an older one answers `not_found`, as the bundled sample does.
            let tasks = threads(query) {
                $0.task != nil && !$0.screened && !$0.done && !$0.trashed && !$0.isWaiting(at: data.now)
            }
            return .json(page(listed(tasks), query))
        } else if route("GET v1/answers") != nil, data.counts.all.answers != nil {
            // Only a server that counts them; an older one answers `not_found`.
            return .json(page(answers(owedBy: query["owedBy"] ?? "", query), query))
        } else if route("GET v1/screening") != nil {
            return .json(page(listed(threads(query) { $0.screened && !$0.done }), query))
        } else if route("GET v1/counts") != nil {
            return .json(data.counts)
        } else if route("GET v1/ai/usage") != nil {
            return usage(timeZone: query["tz"])
        } else if route("GET v1/first-sync") != nil {
            return .json(data.firstSync)
        } else if route("PATCH v1/first-sync") != nil {
            return updateFirstSync(try JSONDecoder().decode(JSONValue.self, from: body))
        } else if route("GET v1/ai/status") != nil {
            return .json(data.aiStatus)
        } else if route("GET v1/ai") != nil {
            return .json(data.ai)
        } else if route("PATCH v1/ai") != nil {
            return .json(updateAi(try JSONDecoder().decode(JSONValue.self, from: body)))
        } else if route("POST v1/ai/test") != nil {
            return .json(
                state.withLock { state in
                    state.data.aiStatus.version += 1
                    return state.data.aiStatus
                })
        } else if route("GET v1/handled") != nil {
            let states = query["states"].map { $0.split(separator: ",").map { ActionState(rawValue: String($0)) } }
            let includeSilent = query["includeSilent"] == "true"
            let attentionOnly = query["attentionOnly"] == "true"
            let everyState = ActionState.known
            return .json(
                Page(
                    items: handled(
                        states: states ?? (attentionOnly ? everyState : [.proposed, .applied]),
                        includeSilent: includeSilent, attentionOnly: attentionOnly)))
        } else if route("GET v1/search") != nil {
            // A stand-in for the server's index: the text anywhere in the subject, snippet, summary or participants, in
            // the inboxes asked for, done ones too; newest first; no match, people or operators.
            let text = (query["q"] ?? "").lowercased()
            let inboxIds = query["inboxIds"].map { $0.split(separator: ",").map(String.init) }
            let found = data.threads.filter { thread in
                (inboxIds?.contains(thread.inboxId) ?? true)
                    && ([thread.subject, thread.snippet, thread.summary ?? ""]
                        + thread.participants.flatMap { [$0.name ?? "", $0.email] })
                        .contains { $0.lowercased().contains(text) }
            }
            let page = paged(listed(found), cursor: query["cursor"], limit: query["limit"].flatMap { Int($0) })
            return .json(
                SearchResult(
                    items: page.items.map { SearchHit(thread: $0) }, nextCursor: page.nextCursor,
                    understood: SearchUnderstood(filters: SearchFilters(inboxIds: inboxIds), text: query["q"] ?? "")))
        } else if route("GET v1/briefs/latest") != nil {
            return .json(data.brief)
        } else if let id = route("GET v1/briefs/:id")?.first {
            return id == data.brief.id ? .json(data.brief) : .error("not_found", "No brief", status: 404)
        } else if let ids = route("GET v1/messages/:id/attachments/:attachmentId") {
            if paused(data.messages.first { $0.id == ids[0] }?.inboxId) {
                return .error(
                    "conflict",
                    "This inbox is paused, so it can't fetch attachments from its mailbox. Resume it first.",
                    status: 409)
            }
            guard
                let attachment = data.messages.first(where: { $0.id == ids[0] })?.attachments.first(where: {
                    $0.id == ids[1]
                })
            else { return .error("not_found", "No attachment", status: 404) }
            return StubReply(
                status: 200, body: Data("bytes of \(attachment.filename)".utf8),
                headers: ["Content-Type": attachment.mimeType])
        } else if let id = route("GET v1/avatars/:id")?.first {
            return avatar(id)
        } else if let id = route("GET v1/threads/:id")?.first {
            guard let detail = data.detail(threadId: id) else { return .error("not_found", "No thread", status: 404) }
            return .json(detail)
        } else if let reply = try actionsReply(method: method, parts: parts, body: body) {
            return reply
        } else if route("POST v1/teach/:id") != nil {
            let accept = (try JSONDecoder().decode([String: Bool].self, from: body))["accept"] ?? false
            return accept ? .json(teachRule()) : .raw("null")
        }
        return .error("not_found", "No route \(key)", status: 404)
    }

    private func teachRule() -> Rule? {
        state.withLock { state in
            guard let teach = state.teach else { return nil }
            let rule = Rule(
                id: "rul_new", inboxId: teach.rule.inboxId, text: teach.rule.text, match: teach.rule.match,
                then: teach.rule.then, source: .correction, createdBy: .person(deviceId: "dev_test"),
                createdAt: state.data.now)
            state.data.rules.append(rule)
            return rule
        }
    }
}
