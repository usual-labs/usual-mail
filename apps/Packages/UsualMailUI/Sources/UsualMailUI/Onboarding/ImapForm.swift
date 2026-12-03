import SwiftUI
import UsualMailDesign
import UsualMailKit

/// Connecting another mailbox by IMAP (`ImapConnect`), in the first run's connect step and the add sheet: the mailbox's
/// address and password, its IMAP and SMTP servers with their ports and TLS, and under "More settings" the user names,
/// the SMTP password and the Sent folder, each saying what an empty one means. The fields scroll where the room is
/// short (`FittedScroll`; in a sheet at most what its window leaves, `GoogleClientGuide.cap`), and below them stay what
/// became of the last try (what is missing, the server's refusal in its words, or "Connected") and Connect, which
/// Return presses. The passwords leave their fields as they are sent.
struct ImapForm: View {
    @Bindable var model: ImapConnect
    /// The dark button, while no inbox is connected yet; then a light one beside the step's own.
    var prominent = true
    @Environment(\.windowSize) private var window
    @State private var showsMore = false

    static let lead =
        "Use the details your mail provider gives for other mail apps. The password stays on your server; no app or "
        + "device sees it again."
    static let passwordNote = "An app password, if your mail provider offers them."
    static let imapTLS = "Use TLS from the start (usually port 993)"
    static let smtpTLS = "Use TLS from the start (usually port 465; leave off for 587)"
    static let more = "More settings"
    static let sentFolderNote =
        "Only when Usual Mail can't find your Sent folder, or finds the wrong one: its name as your mail server lists "
        + "it, for example \"Sent Items\". Mail you send from your other apps is read from it."
    static let connected = "Connected. Your mail is on its way."

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            FittedScroll(cap: GoogleClientGuide.cap(window: window), floor: 120) {
                fields
            }
            switch model.state {
            case .refused(let words):
                StepText(words, color: UsualColor.danger)
                    .transition(.blurReveal)
            case .connected:
                StepText(Self.connected, color: Theme.ink)
                    .transition(.blurReveal)
            case .editing, .busy:
                EmptyView()
            }
            Button(action: connect) {
                if prominent {
                    DarkButtonLabel(title: "Connect", busy: busy, enabled: model.canConnect)
                } else {
                    LightButtonLabel(title: "Connect", busy: busy)
                        .opacity(model.canConnect || busy ? 1 : 0.5)
                }
            }
            .buttonStyle(PlainControlStyle())
            .disabled(!model.canConnect)
            .layoutMark(.connectButton)
            // Return in a field presses it; the step's Continue and the sheet's Done give way meanwhile.
            .keyboardShortcut(.defaultAction)
        }
        .animation(Motion.reveal, value: model.state)
    }

    private var busy: Bool { model.state == .busy }

    private var fields: some View {
        VStack(alignment: .leading, spacing: 10) {
            StepField(label: "Email address", prompt: "you@example.com", text: $model.address)
                .onSubmit(connect)
            VStack(alignment: .leading, spacing: 4) {
                StepField(label: "Password", text: $model.password, secure: true)
                    .onSubmit(connect)
                StepText(Self.passwordNote, size: 10, color: Theme.time)
            }
            server(
                "IMAP server", prompt: "imap.example.com", host: $model.imapHost, port: $model.imapPort,
                secure: $model.imapSecure, tls: Self.imapTLS)
            server(
                "SMTP server", prompt: "smtp.example.com", host: $model.smtpHost, port: $model.smtpPort,
                secure: $model.smtpSecure, tls: Self.smtpTLS)
            Button {
                withAnimation(Motion.move) { showsMore.toggle() }
            } label: {
                HStack(spacing: 6) {
                    Image(systemName: "chevron.right")
                        .font(.system(size: 9, weight: .semibold))
                        .foregroundStyle(Theme.secondary)
                        .rotationEffect(.degrees(showsMore ? 90 : 0))
                    Text(verbatim: Self.more)
                        .font(Theme.sans(12, weight: .medium))
                        .foregroundStyle(Theme.ink)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
                .rowHover()
            }
            .buttonStyle(PlainControlStyle())
            .accessibilityValue(showsMore ? "Shown" : "Hidden")
            if showsMore {
                VStack(alignment: .leading, spacing: 10) {
                    StepField(label: "IMAP user name", prompt: "Same as the email address", text: $model.imapUser)
                        .onSubmit(connect)
                    StepField(label: "SMTP user name", prompt: "Same as the IMAP user name", text: $model.smtpUser)
                        .onSubmit(connect)
                    StepField(
                        label: "SMTP password", prompt: "Same as the IMAP password", text: $model.smtpPassword,
                        secure: true
                    )
                    .onSubmit(connect)
                    VStack(alignment: .leading, spacing: 4) {
                        StepField(label: "Sent folder", prompt: "Found by your server", text: $model.sentFolder)
                            .onSubmit(connect)
                        StepText(Self.sentFolderNote, size: 10, color: Theme.time)
                    }
                }
                .transition(.blurReveal)
            }
        }
    }

    /// A server's name and port side by side, and under them whether TLS starts at once.
    private func server(
        _ label: String, prompt: String, host: Binding<String>, port: Binding<String>, secure: Binding<Bool>,
        tls: String
    ) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .bottom, spacing: 8) {
                StepField(label: label, prompt: prompt, text: host)
                    .onSubmit(connect)
                StepField(label: "Port", text: port)
                    .onSubmit(connect)
                    .frame(width: 64)
            }
            Toggle(isOn: secure) {
                Text(verbatim: tls)
                    .font(Theme.sans(Self.toggleSize))
                    .foregroundStyle(Theme.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            #if os(macOS)
                .toggleStyle(.checkbox)
                .controlSize(.small)
            #endif
        }
    }

    /// The TLS toggles' words: a note's size beside the Mac's small checkbox, the step's words beside the iPhone's switch.
    #if os(macOS)
        private static let toggleSize: CGFloat = 10
    #else
        private static let toggleSize: CGFloat = 12
    #endif

    private func connect() {
        guard model.canConnect else { return }
        Task { await model.connect() }
    }
}
