import Foundation

@testable import UsualMailKit

/// The stand-in server's `POST /v1/inboxes` (docs/contract.md, "Inboxes"): an IMAP inbox from core's
/// `ConnectInboxInput`, `connecting` until its first sync, kept with the others; the provider refusing the login when
/// `credentialsRefusal` is set, with those words.
extension SampleServer {
    /// What the last connect sent, as sent.
    var connected: JSONValue? { state.withLock { $0.credentials["new"] } }

    func connectReply(method: String, parts: [String], body: Data) throws -> StubReply? {
        guard method == "POST", parts == ["v1", "inboxes"] else { return nil }
        let input = try MailJSON.decoder().decode(ConnectInboxInput.self, from: body)
        state.withLock { $0.credentials["new"] = input.credentials }
        if let refusal = state.withLock({ $0.credentialsRefusal }) {
            return .error("provider_error", "The mailbox refused the login: \(refusal)", status: 502)
        }
        guard input.provider == .imap,
            let connection = SampleServer.connection(of: input.credentials, kind: .imap),
            case .imap(let imap, _, _, _, _) = connection
        else { return .error("invalid", "These aren't IMAP credentials.", status: 400) }
        let inbox = state.withLock { state in
            state.nextID += 1
            let inbox = Inbox(
                id: "inb_\(state.nextID)", name: input.name,
                address: input.credentials["address"]?.stringValue ?? imap.user, color: input.color, icon: .house,
                position: state.data.inboxes.count, provider: .imap, connection: connection, trust: .suggest,
                status: .connecting, createdAt: state.data.now)
            state.data.inboxes.append(inbox)
            return inbox
        }
        return .json(inbox)
    }
}
