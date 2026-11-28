import SwiftUI
import UsualMailKit

/// The newest one-time code, in a Liquid Glass pill in the header (the owner's request of 2026-11-28: "if there has
/// been any OTP code in the last, let's say, five minutes, the last one should be shown on top in the header, in a
/// liquid glass pill… It just needs to say what the code is for, and then the code"): what it is for, then the code,
/// large and monospaced. On the Mac one line above the card ("Quillpad  482 913", `MailWindow`); on the iPhone between
/// the switcher and search (`PhoneTopBar`), the name small over the code, since one line of both doesn't fit beside
/// the switcher on a 402-point screen (seen in the simulator, 2026-11-28), a long name cut to the room there is. It shows while the store has a code (`MailStore.recentCode`, which ends five
/// minutes after the mail arrived) and pops in and out with it. A tap copies the code as a secret that ends with it
/// (`Pasteboard.copySecret`), "Copied" taking the name's place for a moment; its menu also opens the mail.
struct CodePill: View {
    let code: RecentCode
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
                name(tint: tint)
                codeText(tint: tint)
            }
            .padding(.horizontal, 16)
        #else
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                name(tint: tint)
                codeText(tint: tint)
            }
            .padding(.horizontal, ControlSize.inset + 2)
            .fixedSize()
        #endif
    }

    /// What the code is for, or "Copied" for a moment after a tap.
    private func name(tint: Color?) -> some View {
        Text(verbatim: feedback.copied ? "Copied" : code.name)
            .font(Theme.sans(CodePillWords.nameSize, weight: feedback.copied ? .medium : .regular))
            .foregroundStyle((tint ?? Theme.ink).opacity(feedback.copied ? 1 : 0.6))
            .lineLimit(1)
            .truncationMode(.tail)
            .contentTransition(.opacity)
    }

    private func codeText(tint: Color?) -> some View {
        Text(verbatim: code.code)
            .font(.system(size: CodePillWords.codeSize, weight: .semibold, design: .monospaced))
            .foregroundStyle(tint ?? Theme.ink)
            .lineLimit(1)
            .fixedSize()
    }

    private func copy() {
        Pasteboard.copySecret(code.code, until: code.endsAt)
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

    /// What VoiceOver says: "Quillpad code: 4 8 2 9 1 3", a character at a time, so the digits aren't read as a number.
    static func spoken(_ code: RecentCode) -> String {
        let characters = code.code.filter { !$0.isWhitespace && $0 != "-" }.map(String.init).joined(separator: " ")
        return "\(code.name) code: \(characters)"
    }
}

extension View {
    /// The code pill while the store has a code, popping in and out with it.
    func codePill(_ code: RecentCode?, open: @escaping (String) -> Void) -> some View {
        modifier(CodePillSlot(code: code, open: open))
    }
}

/// Where the pill shows: the view it is applied to holds it, or nothing.
private struct CodePillSlot: ViewModifier {
    let code: RecentCode?
    let open: (String) -> Void

    func body(content: Content) -> some View {
        content.overlay {
            if let code {
                CodePill(code: code, open: open)
                    .id(code)
                    .transition(.scale(scale: 0.6).combined(with: .opacity))
            }
        }
        .animation(Motion.move, value: code)
    }
}
