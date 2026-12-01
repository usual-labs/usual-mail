import SwiftUI
import UsualMailKit

/// The newest sign-in link, in the code pill's place and glass (the owner's words of 2026-12-01: "give them a pill like
/// codes instead of codes put the button with link there so user can click on it quick"). For a sender the person has
/// let in: who it is from and where it goes ("Lumen Bank · accounts.lumen.example"), small, then "Sign in" (or "Confirm",
/// for a link that confirms an address or an account) with an arrow out, as large as a code; a tap opens it in the
/// browser (Safari, or the Mac's default browser). For a sender not let in, as the owner chose ("Open the mail first",
/// `LinkPillWords.strangersOpenTheLink`): what it is and where it goes ("Sign-in link · accounts.lumen.example"), never
/// the name the sender chose, then "Open the mail" with an envelope; a tap opens the mail, where the person opens the
/// link themselves, and once they let the sender in, its links open at once. The host is the one of the link it opens,
/// never the server's word for it, and never cut from its start (the review of 2026-12-01). The server offers only an
/// `https` link to the sender's proved domain or under it, and this app opens nothing else (`RecentLink.opens`). Nothing
/// marks the mail read, as the code pill doesn't. A link the server doubts (`RecentLink.direct` false: words of an
/// approval or an account action in its mail or path) behaves as a stranger's even from a sender let in, and can't be
/// copied either (the coordinator's call of 2026-12-01). Its menu, led by what a tap does, opens the link (never a
/// stranger's or a doubted one), copies it as a secret that ends (`Pasteboard.copySecret`, as a code; a direct one
/// only), or opens the mail.
struct LinkPill: View {
    let link: RecentLink
    /// When the store stops showing it, by this device's clock (`MailStore.recentCodeEnd`).
    let ends: Date
    /// Opens the link's mail.
    let open: (String) -> Void
    @State private var feedback = CopyFeedback(put: { _ in })
    @Environment(\.openURL) private var openURL
    @Environment(\.railWindow) private var window
    @State private var frame: CGRect = .zero

    var body: some View {
        let tint = RailTone.tint(for: frame, in: window)
        Button(action: tap) {
            label(tint: tint)
                .glassControl()
                .onGeometryChange(for: CGRect.self) {
                    $0.frame(in: .global)
                } action: {
                    frame = $0
                }
        }
        .buttonStyle(PlainControlStyle())
        .contextMenu {
            ForEach(LinkPillWords.menu(for: link), id: \.self) { item in
                Button(LinkPillWords.menuTitle(item)) { perform(item) }
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(LinkPillWords.spoken(link))
        .accessibilityHint(LinkPillWords.hint(opensLink: opensLink))
        .accessibilityAddTraits(opensLink ? .isLink : .isButton)
        .accessibilityActions {
            // A stranger's link opens only from its mail, the pill's own action (the re-check of 2026-12-01).
            if opensLink { Button("Open the mail") { open(link.threadId) } }
            // A doubted link isn't copied either: it opens only through its mail.
            if LinkPillWords.copies(link) { Button("Copy the link", action: copy) }
        }
        .animation(Motion.reveal, value: feedback.copied)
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

    /// Who it is from (or, for a tap that opens the mail, what it is) and where it goes, the first giving way before the
    /// host does, or "Copied" for a moment.
    @ViewBuilder private func whereTo(tint: Color?) -> some View {
        let ink = (tint ?? Theme.ink).opacity(0.6)
        if feedback.copied {
            Text("Copied")
                .font(Theme.sans(CodePillWords.nameSize, weight: .medium))
                .foregroundStyle(tint ?? Theme.ink)
                .lineLimit(1)
                .transition(.opacity)
        } else {
            HStack(spacing: 0) {
                if let lead = LinkPillWords.lead(link, opensLink: opensLink, compact: Self.compact) {
                    Text(verbatim: lead)
                        .lineLimit(1)
                        .truncationMode(.tail)
                    Text(verbatim: " · ")
                        .fixedSize()
                }
                // As the code's domain: it shrinks first, then loses its middle, keeping its start and its domain.
                Text(verbatim: LinkPillWords.host(link))
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                    .truncationMode(.middle)
                    .layoutPriority(1)
            }
            .font(Theme.sans(CodePillWords.nameSize))
            .foregroundStyle(ink)
            .transition(.opacity)
        }
    }

    private func action(tint: Color?) -> some View {
        HStack(spacing: 4) {
            Text(verbatim: LinkPillWords.title(link, opensLink: opensLink, compact: Self.compact))
            Image(systemName: LinkPillWords.symbol(opensLink: opensLink))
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

    /// Whether a tap opens the link, or (for a sender not let in, or a doubted link) the mail.
    private var opensLink: Bool { LinkPillWords.tapOpensLink(link) }

    private func tap() {
        perform(opensLink ? .openLink : .openMail)
    }

    private func perform(_ item: LinkPillWords.MenuItem) {
        switch item {
        case .openLink: go()
        case .copyLink: copy()
        case .openMail: open(link.threadId)
        }
    }

    /// Opens the link in the browser, only as `RecentLink.opens` allows it, and only a link a tap may open (a safety net:
    /// nothing offers it otherwise; the third re-check of 2026-12-01).
    private func go() {
        guard LinkPillWords.tapOpensLink(link), let url = link.opens else { return }
        openURL(url)
    }

    /// Copies the link as the code pill copies a code: until the pill's end, and at least two minutes from now; never a
    /// doubted one.
    private func copy() {
        guard LinkPillWords.copies(link), let url = link.opens else { return }
        Pasteboard.copySecret(url.absoluteString, until: CodePillWords.copyEnd(ends: ends, now: Date()))
        Task { await feedback.show() }
    }
}

/// The link pill's words, and what its tap does.
enum LinkPillWords {
    /// Whether a tap on a sender's link opens it when the person hasn't let the sender in, or opens the mail first. The
    /// owner chose the mail (2026-12-01, "Open the mail first"): they open the link there, and once they let the sender
    /// in, its links open at once. A test pins it.
    static let strangersOpenTheLink = false

    /// What the pill's menu offers, in its order.
    enum MenuItem: Hashable {
        case openLink, copyLink, openMail
    }

    /// What a tap does, in the large words: "Sign in" or "Confirm", or "Open the mail" when it opens the mail ("Open
    /// mail" on the iPhone's narrow pill, `compact`).
    static func title(_ link: RecentLink, opensLink: Bool, compact: Bool = false) -> String {
        guard opensLink else { return compact ? "Open mail" : "Open the mail" }
        return link.kind == .confirm ? "Confirm" : "Sign in"
    }

    /// The large words' symbol: an arrow out of the app to the site, or the mail.
    static func symbol(opensLink: Bool) -> String {
        opensLink ? "arrow.up.right" : "envelope"
    }

    /// What it is: "Sign-in link", or "Confirmation link".
    static func what(_ link: RecentLink) -> String {
        link.kind == .confirm ? "Confirmation link" : "Sign-in link"
    }

    /// The sender's name, only for a sender let in and when it gives one.
    static func name(_ link: RecentLink) -> String? {
        link.letIn && !link.name.isEmpty ? link.name : nil
    }

    /// The small words before the host: the sender's name (`name`), or, when a tap opens the mail and there is none,
    /// what it is, since the large words then say only where a tap goes. On the iPhone's narrow pill (`compact`) only a
    /// name: "Sign-in link" left no room for the host there (seen on the simulator, 2026-12-01).
    static func lead(_ link: RecentLink, opensLink: Bool, compact: Bool = false) -> String? {
        name(link) ?? (opensLink || compact ? nil : what(link))
    }

    /// The host of the link a tap opens (`RecentLink.opens`), never the server's word for it.
    static func host(_ link: RecentLink) -> String {
        link.opens.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false)?.percentEncodedHost } ?? link.host
    }

    /// The small line: "Lumen Bank · accounts.lumen.example", "Sign-in link · accounts.lumen.example", or the host.
    static func from(_ link: RecentLink, opensLink: Bool) -> String {
        lead(link, opensLink: opensLink).map { "\($0) · \(host(link))" } ?? host(link)
    }

    /// What VoiceOver says: "Sign-in link from Lumen Bank, to accounts.lumen.example".
    static func spoken(_ link: RecentLink) -> String {
        name(link).map { "\(what(link)) from \($0), to \(host(link))" } ?? "\(what(link)) to \(host(link))"
    }

    /// What VoiceOver says a tap does.
    static func hint(opensLink: Bool) -> String {
        opensLink ? "Opens the link in your browser." : "Opens the mail, with the link in it."
    }

    /// Whether a tap opens the link: only a direct one (nothing in its mail or path doubts it) from a sender let in;
    /// otherwise the mail (the owner's "Open the mail first", which the coordinator extended to doubted links on
    /// 2026-12-01).
    static func tapOpensLink(
        _ link: RecentLink, strangersOpenTheLink: Bool = LinkPillWords.strangersOpenTheLink
    ) -> Bool {
        (link.letIn || strangersOpenTheLink) && link.direct
    }

    /// Whether the menu and VoiceOver offer to copy it: only a direct link. A doubted one opens only through its mail.
    static func copies(_ link: RecentLink) -> Bool { link.direct }

    /// The menu, led by what a tap does: for a link that opens, Open Link; for one that opens the mail, Open the Mail,
    /// and no Open Link, since a stranger's or a doubted link opens only from its mail (the re-checks of 2026-12-01).
    /// Copy Link only for a direct link.
    static func menu(for link: RecentLink) -> [MenuItem] {
        if tapOpensLink(link) { return [.openLink, .copyLink, .openMail] }
        return copies(link) ? [.openMail, .copyLink] : [.openMail]
    }

    static func menuTitle(_ item: MenuItem) -> String {
        switch item {
        case .openLink: "Open Link"
        case .copyLink: "Copy Link"
        case .openMail: "Open the Mail"
        }
    }
}
