import SwiftUI
import UsualMailKit

/// The kinds of mailbox the first run's connect step and the add sheet connect.
enum MailboxKind: Hashable, Sendable {
    /// By signing in with Google (`GoogleSignInStep`).
    case gmail
    /// By IMAP, with SMTP for sending (`ImapForm`).
    case imap
}

/// What the connect step and the add sheet offer: Gmail always, as before, and another mailbox by IMAP where the
/// server takes it (`ServerInfo.connects(.imap)`: listed, or a server before 0.2.0, which sends no list and takes both).
/// Until the server has said what it is, Gmail alone, so nothing it can't connect is offered (a server on Cloudflare
/// takes Gmail only).
enum MailboxChoice {
    static func offered(_ info: ServerInfo?) -> [MailboxKind] {
        guard let info, info.connects(.imap) else { return [.gmail] }
        return [.gmail, .imap]
    }

    /// Each kind's row.
    static func title(_ kind: MailboxKind) -> String {
        switch kind {
        case .gmail: "Gmail"
        case .imap: "Another mailbox (IMAP)"
        }
    }
}

/// The kinds offered as choice rows, side by side where they fit, one above the other where they don't.
struct MailboxKindChoice: View {
    let kinds: [MailboxKind]
    let chosen: MailboxKind
    let choose: (MailboxKind) -> Void

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 8) { rows }
            VStack(spacing: 6) { rows }
        }
    }

    private var rows: some View {
        ForEach(kinds, id: \.self) { kind in
            ChoiceRow(title: MailboxChoice.title(kind), selected: kind == chosen) {
                withAnimation(Motion.move) { choose(kind) }
            }
        }
    }
}
