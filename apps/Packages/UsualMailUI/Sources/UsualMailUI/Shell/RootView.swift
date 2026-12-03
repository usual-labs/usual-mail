import SwiftUI
import UsualMailKit

/// The app's root: pairing until the device is paired, then the mail (the Mac's window, or the iPhone's). Before
/// pairing, the person may look around with sample mail instead (`OnboardingProgress.looksAround`, kept across launches
/// until they leave it): the visitor's sample in the mail window, with a marker that leads back to pairing. A paired
/// device never shows it. Pairing links (`usualmail://pair`) come in here (`PairingDoor`), on a cold start too.
public struct RootView: View {
    let session: AppSession
    @State private var door = PairingDoor()
    /// The sample's own session, never paired: no token, nothing in the Keychain, no copy on disk. Its Disconnect does
    /// nothing, as it has nothing to forget.
    @State private var sampleSession = AppSession(
        credentials: MemoryCredentialStore(), databaseDirectory: nil, deviceName: "Sample", listens: false)

    private var progress: OnboardingProgress { .shared }

    public init(session: AppSession) {
        self.session = session
    }

    public var body: some View {
        // The sample and pairing hand over in a blur when the person moves between them (`lookAround`, `leaveSample`).
        ZStack {
            content
        }
        .onOpenURL { door.open($0, session: session) }
        .onChange(of: stage) { _, stage in
            // Paired by any way, the device is done with the sample, so a later disconnect shows pairing.
            if stage == .paired { progress.stopLookingAround() }
            door.handle(session: session)
        }
        .overlay { PairingNotice(door: door) }
        .pairingSwitchQuestion(door, session: session)
    }

    @ViewBuilder private var content: some View {
        switch session.state {
        case .starting:
            Wallpaper()
        case .unpaired:
            if progress.looksAround {
                SampleMailView(session: sampleSession, data: .visitor, keepsActions: true)
                    .environment(\.sampleExit, SampleExit(leave: leaveSample))
                    .transition(.blurReveal)
            } else {
                PairingView(session: session, door: door, lookAround: lookAround)
                    .transition(.blurReveal)
            }
        case .paired(let store):
            #if os(macOS)
                MailWindow(session: session)
                    .environment(store)
                    .id(ObjectIdentifier(store))
            #else
                PhoneWindow(session: session)
                    .environment(store)
                    .id(ObjectIdentifier(store))
            #endif
        }
    }

    /// Whether the device knows yet if it is paired, and is.
    private enum Stage: Hashable {
        case starting, unpaired, paired
    }

    private var stage: Stage {
        switch session.state {
        case .starting: .starting
        case .unpaired: .unpaired
        case .paired: .paired
        }
    }

    /// The welcome's "Look around with sample mail" and the server step's link to it.
    private func lookAround() {
        withAnimation(Motion.move) { progress.lookAround() }
    }

    /// The marker's "Connect your server": back to pairing, at the server's address, as someone running their own
    /// server. No pairing is touched; there is none.
    private func leaveSample() {
        withAnimation(Motion.move) {
            progress.chooseOwnServer()
            progress.stopLookingAround()
        }
    }
}
