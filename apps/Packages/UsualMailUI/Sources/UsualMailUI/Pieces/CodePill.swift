import SwiftUI
import UsualMailKit

/// The newest one-time code, in a Liquid Glass pill in the header (the owner's request of 2026-11-28: "if there has
/// been any OTP code in the last, let's say, five minutes, the last one should be shown on top in the header, in a
/// liquid glass pill… It just needs to say what the code is for, and then the code"): who it is from, then the code,
/// large and monospaced. Who it is from is the sender's name with the domain the mail came from ("Lumen Bank · lumen.example"), or
/// the domain alone: a name is the sender's own to write, so the domain always shows (the review of 2026-11-28), and a
/// sender not let in has no name at all, whatever the server sent, as on the link pill (the re-check of 2026-12-01). On the Mac one line above the card (`MailWindow`); on the iPhone between the
/// switcher and search (`PhoneTopBar`), who it is from small over the code, since one line of both doesn't fit beside
/// the switcher on a 402-point screen (seen in the simulator, 2026-11-28): the name gives way to the domain, and a
/// domain too long shrinks, then loses its middle, never its start. It shows while the store has a code (`MailStore.recentCode`, which ends five minutes
/// after the mail arrived) and pops in and out with it. A tap copies the code as a secret that ends
/// (`Pasteboard.copySecret`), "Copied" taking the sender's place for a moment; its menu also opens the mail.
struct CodePill: View {
    let code: RecentCode
    /// When the store stops showing it, by this device's clock (`MailStore.recentCodeEnd`).
    let ends: Date
    /// Opens the code's mail.
    let open: (String) -> Void
    @State private var feedback = CopyFeedback(put: { _ in })
    @Environment(\.railWindow) private var window
    @State private var frame: CGRect = .zero

    var body: some View {
        let tint = RailTone.tint(for: frame, in: window)
        Button(action: copy) {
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
            Button("Copy Code", action: copy)
            Button("Open the Mail") { open(code.threadId) }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(CodePillWords.spoken(code))
        .accessibilityHint("Copies the code.")
        .accessibilityAction(named: "Open the mail") { open(code.threadId) }
        .animation(Motion.reveal, value: feedback.copied)
        .animation(Motion.reveal, value: tint == nil)
    }

    @ViewBuilder private func label(tint: Color?) -> some View {
        #if os(iOS)
            VStack(spacing: 0) {
                sender(tint: tint)
                codeText(tint: tint)
            }
            .padding(.horizontal, 16)
        #else
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                sender(tint: tint)
                codeText(tint: tint)
            }
            .padding(.horizontal, ControlSize.inset + 2)
            .fixedSize()
        #endif
    }

    /// Who the code is from, the name giving way before the domain does, or "Copied" for a moment after a tap.
    @ViewBuilder private func sender(tint: Color?) -> some View {
        let ink = (tint ?? Theme.ink).opacity(0.6)
        let font = Theme.sans(CodePillWords.nameSize)
        if feedback.copied {
            Text("Copied")
                .font(Theme.sans(CodePillWords.nameSize, weight: .medium))
                .foregroundStyle(tint ?? Theme.ink)
                .lineLimit(1)
                .transition(.opacity)
        } else {
            HStack(spacing: 0) {
                if let name = CodePillWords.name(code) {
                    Text(verbatim: name)
                        .lineLimit(1)
                        .truncationMode(.tail)
                    Text(verbatim: " · ")
                        .fixedSize()
                }
                // Never cut from its start: "evil-whatsapp.example" must not read "…whatsapp.example" (the re-check
                // of 2026-11-28). It shrinks first, and only then loses its middle, keeping its start and suffix.
                Text(verbatim: code.domain)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                    .truncationMode(.middle)
                    .layoutPriority(1)
            }
            .font(font)
            .foregroundStyle(ink)
            .transition(.opacity)
        }
    }

    private func codeText(tint: Color?) -> some View {
        Text(verbatim: code.code)
            .font(.system(size: CodePillWords.codeSize, weight: .semibold, design: .monospaced))
            .foregroundStyle(tint ?? Theme.ink)
            .lineLimit(1)
            .fixedSize()
    }

    /// Copies the code until the pill's end, and at least two minutes from now, so a tap just before the end still
    /// leaves time to paste (the review of 2026-11-28).
    private func copy() {
        Pasteboard.copySecret(code.code, until: CodePillWords.copyEnd(ends: ends, now: Date()))
        Task { await feedback.show() }
    }
}

/// The pill's words.
enum CodePillWords {
    /// The code's size, larger than the controls' words so it reads at a glance, and the name's: on the iPhone both
    /// lines fit the 44-point pill.
    #if os(iOS)
        static let codeSize: CGFloat = 17
        static let nameSize: CGFloat = 11
    #else
        static let codeSize: CGFloat = 15
        static let nameSize: CGFloat = 12
    #endif

    /// The least time a copied code stays on the iPhone's pasteboard.
    static let leastCopy: TimeInterval = 2 * 60

    /// When a code copied at `now` leaves the iPhone's pasteboard: when the pill ends, or two minutes on if that is
    /// later.
    static func copyEnd(ends: Date, now: Date) -> Date {
        max(ends, now.addingTimeInterval(leastCopy))
    }

    /// What VoiceOver says: "Code from Lumen Bank, lumen.example: 4 8 2 9 1 3", the code a character at a time, so the digits aren't
    /// read as a number.
    static func spoken(_ code: RecentCode) -> String {
        let characters = code.code.filter { !$0.isWhitespace && $0 != "-" }.map(String.init).joined(separator: " ")
        let from = name(code).map { "\($0), \(code.domain)" } ?? code.domain
        return "Code from \(from): \(characters)"
    }

    /// The sender's name beside the domain: only for a sender let in, as on the link pill (the re-check of 2026-12-01).
    static func name(_ code: RecentCode) -> String? {
        code.shownName
    }
}

extension View {
    /// The code pill, or the link pill (`LinkPill`) when the store's newest is a sign-in link, popping in and out with
    /// it; `ends` is when the store stops showing it.
    func codePill(_ pill: RecentPill?, ends: Date?, open: @escaping (String) -> Void) -> some View {
        modifier(CodePillSlot(pill: pill, ends: ends, open: open))
    }
}

/// Where the pill shows: the view it is applied to holds it, or nothing.
private struct CodePillSlot: ViewModifier {
    let pill: RecentPill?
    let ends: Date?
    let open: (String) -> Void

    func body(content: Content) -> some View {
        content.overlay {
            switch pill {
            case .code(let code):
                CodePill(code: code, ends: ends ?? code.endsAt, open: open)
                    .id(pill)
                    .transition(.scale(scale: 0.6).combined(with: .opacity))
            case .link(let link):
                LinkPill(link: link, ends: ends ?? link.endsAt, open: open)
                    .id(pill)
                    .transition(.scale(scale: 0.6).combined(with: .opacity))
            case nil:
                EmptyView()
            }
        }
        .animation(Motion.move, value: pill)
    }
}
