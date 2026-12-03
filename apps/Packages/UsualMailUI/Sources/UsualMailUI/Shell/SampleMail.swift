import SwiftUI
import UsualMailKit

/// The mail window on a sample with no server behind it: the sample a person looks around in before they have a server
/// (`RootView`, release builds too: the visitor's sample, its actions kept, with the marker that leaves it), and in
/// debug builds `-UsualMailSample YES`'s (`LaunchOptions`, actions taken back as offline, no marker, for captures).
/// Either is the Mac's window or the iPhone's on `MailStore.sample`, whose copy lives in memory only, under a session
/// of its own that is never paired: nothing it does reaches a server, the Keychain or a paired server's copy on disk.
public struct SampleMailView: View {
    let session: AppSession
    let data: SampleData
    let keepsActions: Bool
    /// Threads that arrive three seconds after it opens, by the event new mail comes with (`-UsualMailArrive`).
    let arriving: [MailThread]
    @State private var store: MailStore?
    @State private var problem: String?

    init(session: AppSession, data: SampleData, keepsActions: Bool = false, arriving: [MailThread] = []) {
        self.session = session
        self.data = data
        self.keepsActions = keepsActions
        self.arriving = arriving
    }

    #if DEBUG
        /// `-UsualMailSample YES`: the sample as the launch options make it (`LaunchOptions.sampleAtLaunch`).
        public init(session: AppSession) {
            let sample = LaunchOptions.current.sampleAtLaunch
            self.init(session: session, data: sample.data, arriving: sample.arriving)
        }
    #endif

    public var body: some View {
        if let store {
            #if os(macOS)
                MailWindow(session: session)
                    .environment(store)
            #else
                PhoneWindow(session: session)
                    .environment(store)
            #endif
        } else {
            // The wallpaper while the sample fills its copy in memory, as before a paired copy opens.
            Wallpaper()
                .overlay {
                    if let problem {
                        Text(verbatim: problem)
                            .font(Theme.sans(12))
                            .foregroundStyle(Theme.ink)
                            .padding(24)
                            .background(Theme.card, in: RoundedRectangle(cornerRadius: 16))
                    }
                }
                .task {
                    do {
                        let loaded = try await MailStore.sample(data, keepsActions: keepsActions)
                        store = loaded
                        // Its own task: this one ends as the wallpaper goes.
                        Task { await Self.arrive(arriving, in: loaded) }
                    } catch {
                        problem = "Couldn't load the sample: \(error.localizedDescription)"
                    }
                }
        }
    }

    /// `arriving`, three seconds after it opens, by the event new mail comes with.
    private static func arrive(_ threads: [MailThread], in store: MailStore) async {
        guard !threads.isEmpty else { return }
        guard (try? await Task.sleep(for: .seconds(3))) != nil else { return }
        for thread in threads { await store.receive(.threadChanged(thread)) }
    }
}

/// Leaving the sample a person looks around in, for the pairing screens (`SampleMarker`'s "Connect your server").
struct SampleExit: Equatable {
    let leave: @MainActor () -> Void

    /// Every exit does the same, so a new one changes nothing that shows.
    static func == (lhs: SampleExit, rhs: SampleExit) -> Bool { true }
}

extension EnvironmentValues {
    /// The way out of the sample a person looks around in. Nil anywhere else, a paired window or the debug sample,
    /// which then shows no marker.
    @Entry var sampleExit: SampleExit? = nil
}

/// The sample's marker, always at the card's foot (on the Mac in the card, under the undo strip; on the iPhone above
/// the row of tabs): "Sample mail" and "Connect your server", which leaves the sample for the pairing screens. In the
/// undo strip's look. Only where `sampleExit` is given: never in a paired window or the debug sample.
struct SampleMarker: View {
    @Environment(\.sampleExit) private var exit

    /// How much room the Mac's card keeps under its lists' last rows, so the marker never hides one: its height and the
    /// 20 points under it.
    static let room: CGFloat = UndoStrip.height + 20

    var body: some View {
        if let exit {
            HStack(spacing: 12) {
                Text(verbatim: Onboarding.Sample.marker)
                    .font(Theme.sans(12, weight: .medium))
                    .foregroundStyle(Theme.ink)
                Button(action: exit.leave) {
                    StripButtonLabel(title: Onboarding.Sample.connect)
                }
                .buttonStyle(PlainControlStyle())
            }
            .stripCapsule()
            .accessibilityElement(children: .contain)
            .transition(.blurReveal)
        }
    }
}
