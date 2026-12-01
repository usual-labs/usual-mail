import SwiftUI
import UsualMailKit

/// The newest sign-in link, in the code pill's place and glass (the owner's words of 2026-12-01: "give them a pill like
/// codes instead of codes put the button with link there so user can click on it quick"). Since the owner's "Always
/// open the mail" of the same day, a tap opens the link's mail, never the link, for every sender: the person opens the
/// link there, beside everything the mail says. The pill says what it is, who it is from (only for a sender the person
/// let in) and where the link goes, small ("Sign-in link from Lumen Bank · accounts.lumen.example"; the host alone on
/// the iPhone's narrow pill), then "Open the mail" with an envelope, as large as a code. The
/// host is the server's, of an `https` link to the sender's proved domain or under it; the app never has the link
/// itself (`RecentLink`). Nothing marks the mail read, as the code pill doesn't. It has no menu: there is nothing to
/// open or copy but the mail.
struct LinkPill: View {
    let link: RecentLink
    /// Opens the link's mail.
    let open: (String) -> Void
    @Environment(\.railWindow) private var window
    @State private var frame: CGRect = .zero

    var body: some View {
        let tint = RailTone.tint(for: frame, in: window)
        Button {
            open(link.threadId)
        } label: {
            label(tint: tint)
                .glassControl()
                .onGeometryChange(for: CGRect.self) {
                    $0.frame(in: .global)
                } action: {
                    frame = $0
                }
        }
        .buttonStyle(PlainControlStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(LinkPillWords.spoken(link))
        .accessibilityHint(LinkPillWords.hint)
        .accessibilityAddTraits(.isButton)
        .animation(Motion.reveal, value: tint == nil)
    }

    @ViewBuilder private func label(tint: Color?) -> some View {
        #if os(iOS)
            VStack(spacing: 0) {
                whereTo(tint: tint)
                action(tint: tint)
            }
            .padding(.horizontal, 16)
        #else
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                whereTo(tint: tint)
                action(tint: tint)
            }
            .padding(.horizontal, ControlSize.inset + 2)
            .fixedSize()
        #endif
    }

    /// What it is and who it is from, then where it goes, the first giving way before the host does.
    private func whereTo(tint: Color?) -> some View {
        HStack(spacing: 0) {
            if let lead = LinkPillWords.lead(link, compact: Self.compact) {
                Text(verbatim: lead)
                    .lineLimit(1)
                    .truncationMode(.tail)
                Text(verbatim: " · ")
                    .fixedSize()
            }
            // As the code's domain: it shrinks first, then loses its middle, keeping its start and its domain.
            Text(verbatim: link.host)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .truncationMode(.middle)
                .layoutPriority(1)
        }
        .font(Theme.sans(CodePillWords.nameSize))
        .foregroundStyle((tint ?? Theme.ink).opacity(0.6))
    }

    private func action(tint: Color?) -> some View {
        HStack(spacing: 4) {
            Text(verbatim: LinkPillWords.title(compact: Self.compact))
            Image(systemName: LinkPillWords.symbol)
                .font(.system(size: CodePillWords.codeSize - 4, weight: .semibold))
        }
        .font(.system(size: CodePillWords.codeSize, weight: .semibold))
        .foregroundStyle(tint ?? Theme.ink)
        .lineLimit(1)
        #if os(iOS)
            // The pill's width is what the top row leaves it: a little smaller rather than out of the glass.
            .minimumScaleFactor(0.8)
        #else
            .fixedSize()
        #endif
    }

    /// The iPhone's pill is two narrow lines between the switcher and search; the Mac's is one line with room.
    #if os(iOS)
        static let compact = true
    #else
        static let compact = false
    #endif
}

/// The link pill's words. A tap always opens the mail (the owner's "Always open the mail", 2026-12-01).
enum LinkPillWords {
    /// What a tap does, in the large words: "Open the mail", or "Open mail" on the iPhone's narrow pill (`compact`).
    static func title(compact: Bool) -> String {
        compact ? "Open mail" : "Open the mail"
    }

    /// The large words' symbol: the mail.
    static let symbol = "envelope"

    /// What VoiceOver says a tap does.
    static let hint = "Opens the mail, with the link in it."

    /// What it is: "Sign-in link", or "Confirmation link".
    static func what(_ link: RecentLink) -> String {
        link.kind == .confirm ? "Confirmation link" : "Sign-in link"
    }

    /// The sender's name, only for a sender let in and when it gives one.
    static func name(_ link: RecentLink) -> String? {
        link.letIn && !link.name.isEmpty ? link.name : nil
    }

    /// The small words before the host: what it is and who it is from ("Sign-in link from Lumen Bank"); none on the
    /// iPhone's narrow pill (`compact`), where the host needs all the room: "Sign-in link" or a name was squeezed to
    /// nothing, and even "Sign in" cut the host to "quillp…ample" (seen on the simulator, 2026-12-01). VoiceOver still
    /// says what it is (`spoken`).
    static func lead(_ link: RecentLink, compact: Bool) -> String? {
        if compact { return nil }
        return name(link).map { "\(what(link)) from \($0)" } ?? what(link)
    }

    /// The small line: "Sign-in link from Lumen Bank · accounts.lumen.example", "Sign-in link · accounts.lumen.example",
    /// or on the iPhone the host alone.
    static func from(_ link: RecentLink, compact: Bool = false) -> String {
        lead(link, compact: compact).map { "\($0) · \(link.host)" } ?? link.host
    }

    /// What VoiceOver says: "Sign-in link from Lumen Bank, to accounts.lumen.example".
    static func spoken(_ link: RecentLink) -> String {
        name(link).map { "\(what(link)) from \($0), to \(link.host)" } ?? "\(what(link)) to \(link.host)"
    }
}
