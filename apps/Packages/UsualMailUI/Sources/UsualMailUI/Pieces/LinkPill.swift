import SwiftUI
import UsualMailKit

/// The newest sign-in link, in the code pill's place and glass (the owner's words of 2026-12-01: "give them a pill like
/// codes instead of codes put the button with link there so user can click on it quick"): who it is from and where it
/// goes ("Lumen Bank · accounts.lumen.example"), small, then "Sign in" with an arrow, as large as a code. The host always
/// shows, never cut from its start: the server offers only an `https` link to the sender's proved domain or under it,
/// and this app opens nothing else (`RecentLink.opens`), so the host is where it goes. A tap opens it in the browser
/// (Safari, or the Mac's default browser), as the owner chose; nothing marks the mail read, as the code pill doesn't.
/// Its menu opens it too, copies it as a secret that ends (`Pasteboard.copySecret`, as a code), or opens the mail.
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
        Button(action: go) {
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
            Button("Open Link", action: go)
            Button("Copy Link", action: copy)
            Button("Open the Mail") { open(link.threadId) }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(LinkPillWords.spoken(link))
        .accessibilityHint("Opens the link in your browser.")
        .accessibilityAddTraits(.isLink)
        .accessibilityAction(named: "Copy the link", copy)
        .accessibilityAction(named: "Open the mail") { open(link.threadId) }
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

    /// Who it is from and where it goes, the name giving way before the host does, or "Copied" for a moment.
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
                if !link.name.isEmpty {
                    Text(verbatim: link.name)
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
            .foregroundStyle(ink)
            .transition(.opacity)
        }
    }

    private func action(tint: Color?) -> some View {
        HStack(spacing: 4) {
            Text(verbatim: LinkPillWords.title)
            Image(systemName: "arrow.up.right")
                .font(.system(size: CodePillWords.codeSize - 4, weight: .semibold))
        }
        .font(.system(size: CodePillWords.codeSize, weight: .semibold))
        .foregroundStyle(tint ?? Theme.ink)
        .lineLimit(1)
        .fixedSize()
    }

    /// Opens the link in the browser, only as `RecentLink.opens` allows it.
    private func go() {
        guard let url = link.opens else { return }
        openURL(url)
    }

    /// Copies the link as the code pill copies a code: until the pill's end, and at least two minutes from now.
    private func copy() {
        guard let url = link.opens else { return }
        Pasteboard.copySecret(url.absoluteString, until: CodePillWords.copyEnd(ends: ends, now: Date()))
        Task { await feedback.show() }
    }
}

/// The link pill's words.
enum LinkPillWords {
    static let title = "Sign in"

    /// Who it is from and where it goes: "Lumen Bank · accounts.lumen.example", or the host alone.
    static func from(_ link: RecentLink) -> String {
        link.name.isEmpty ? link.host : "\(link.name) · \(link.host)"
    }

    /// What VoiceOver says: "Sign-in link from Lumen Bank, to accounts.lumen.example".
    static func spoken(_ link: RecentLink) -> String {
        link.name.isEmpty ? "Sign-in link to \(link.host)" : "Sign-in link from \(link.name), to \(link.host)"
    }
}
