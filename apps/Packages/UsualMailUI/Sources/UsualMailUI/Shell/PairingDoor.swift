import Foundation
import Observation
import SwiftUI
import UsualMailKit

/// Where pairing links (`usualmail://pair`, `PairingLink`) come in, and what each leads to (`PairingLink.Outcome`): the
/// "Connect to your server" step filled in (`fill`), the sample left for it, a short notice, or the question before
/// leaving another server (`switching`). Nothing is ever paired, signed out or disconnected but on the person's own
/// press. A link that launches the app waits until the app knows whether it is paired. The code is held only until the
/// step takes it into its field (`takeFill`) or the question is answered: never logged, never kept on disk.
@MainActor
@Observable
final class PairingDoor {
    /// A link to another server, asked about first.
    struct Switch: Identifiable, Equatable {
        let id = UUID()
        let link: PairingLink
        let from: ServerAddress
    }

    /// A short notice; its own id, so the same words again show again.
    struct Notice: Identifiable, Equatable {
        let id = UUID()
        let words: String
    }

    /// The address and code the server step takes next.
    private(set) var fill: PairingLink?
    /// Rises with each fill, so a step already showing takes the next one too.
    private(set) var fills = 0
    private(set) var notice: Notice?
    /// The question waiting for the person's answer.
    private(set) var switching: Switch?
    /// A link opened before the app knew whether it is paired.
    @ObservationIgnored private var waiting: URL?
    @ObservationIgnored private let progress: OnboardingProgress

    init(progress: OnboardingProgress = .shared) {
        self.progress = progress
    }

    /// A link opened (`onOpenURL`): handled at once, or once the app knows whether it is paired.
    func open(_ url: URL, session: AppSession) {
        waiting = url
        handle(session: session)
    }

    /// Handles the link waiting, if the app knows whether it is paired: not paired, the step filled in (leaving the
    /// sample first); paired with that server, a notice; with another, the question.
    func handle(session: AppSession) {
        guard let url = waiting else { return }
        let paired: ServerAddress?
        switch session.state {
        case .starting: return
        case .unpaired: paired = nil
        case .paired: paired = session.credentials?.server
        }
        waiting = nil
        switch PairingLink.outcome(of: url, pairedWith: paired, inSample: progress.looksAround) {
        case .refused:
            say(Onboarding.PairingLinkWords.refused)
        case .alreadyConnected(let server):
            say(Onboarding.PairingLinkWords.alreadyConnected(server.displayName))
        case .fill(let link):
            offer(link)
        case .leaveSample(let link):
            progress.stopLookingAround()
            offer(link)
        case .askToSwitch(let link, let from):
            switching = Switch(link: link, from: from)
        }
    }

    /// The person's yes to `question`: as "Use another server…" does, this device disconnects from the server it is
    /// paired with (revoked there, its copy forgotten), then the step shows the link's address and code. Nothing is
    /// sent to the new server until the person presses Connect.
    func confirm(_ question: Switch, session: AppSession) async {
        if switching?.id == question.id { switching = nil }
        offer(question.link)
        await session.disconnect()
        // Still paired (it was already disconnecting, or had no sign-in to forget): the code goes nowhere.
        if case .paired = session.state { fill = nil }
    }

    /// Cancel: nothing changes, and the link is forgotten.
    func cancelSwitch() {
        switching = nil
    }

    /// The step's address and code, handed over once: nil after, so the code stays only in the step's field.
    func takeFill() -> PairingLink? {
        defer { fill = nil }
        return fill
    }

    func dismiss(_ notice: Notice) {
        if self.notice == notice { self.notice = nil }
    }

    /// The step, filled in: the person wants their own server, so pairing opens at it (`choseOwnServer`).
    private func offer(_ link: PairingLink) {
        progress.chooseOwnServer()
        fill = link
        fills += 1
    }

    private func say(_ words: String) {
        notice = Notice(words: words)
    }
}

/// The door's notice, near the top of the window, where a list says its own few words (`TopWord`), for four seconds or
/// until tapped, and said to VoiceOver.
struct PairingNotice: View {
    let door: PairingDoor

    /// How long a notice stays.
    static let shown: Duration = .seconds(4)

    var body: some View {
        GeometryReader { geometry in
            ZStack {
                if let notice = door.notice {
                    Text(verbatim: notice.words)
                        .multilineTextAlignment(.center)
                        .topCapsule()
                        .onTapGesture { door.dismiss(notice) }
                        .accessibilityAddTraits(.isStaticText)
                        .transition(.blurReveal)
                        .task(id: notice.id) {
                            AccessibilityNotification.Announcement(notice.words).post()
                            guard (try? await Task.sleep(for: Self.shown)) != nil else { return }
                            door.dismiss(notice)
                        }
                }
            }
            .animation(Motion.move, value: door.notice)
            .padding(.horizontal, 24)
            .frame(maxWidth: .infinity)
            .padding(.top, Self.top(window: geometry.size))
        }
        // Over the whole window, it takes no click unless a notice shows.
        .allowsHitTesting(door.notice != nil)
        #if os(macOS)
            .ignoresSafeArea()
        #endif
    }

    /// Where the top of a list is, 12 points under it (`TopWord.inset`): on the Mac under the window's top and the row
    /// of tabs (`MailLayout`), on the iPhone under its top row, within the safe area.
    static func top(window: CGSize) -> CGFloat {
        #if os(macOS)
            MailLayout(size: window).top + ControlSize.height + MailLayout.gap + TopWord.inset
        #else
            ControlSize.height + PhoneLayout.gap + TopWord.inset
        #endif
    }
}

extension View {
    /// The door's question for a link to another server: "Connect to {new} instead of {current}?", its red Disconnect,
    /// and Cancel, the system's, which Escape presses; Return presses neither, the red one being destructive (as a
    /// swipe's question, `swipeQuestion`).
    func pairingSwitchQuestion(_ door: PairingDoor, session: AppSession) -> some View {
        let question = door.switching
        let shown = Binding(get: { door.switching != nil }, set: { if !$0 { door.cancelSwitch() } })
        let title = question.map {
            Onboarding.PairingLinkWords.switchTitle(to: $0.link.address.displayName, from: $0.from.displayName)
        }
        return alert(title ?? "", isPresented: shown, presenting: question) { question in
            Button(Onboarding.PairingLinkWords.disconnect, role: .destructive) {
                Task { await door.confirm(question, session: session) }
            }
            Button("Cancel", role: .cancel) { door.cancelSwitch() }
        } message: { question in
            Text(verbatim: Onboarding.PairingLinkWords.switchWords(from: question.from.displayName))
        }
    }
}
