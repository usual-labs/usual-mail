import SwiftUI
import UsualMailKit
import UsualMailUI

@main
struct UsualMailApp: App {
    @State private var session: AppSession
    @Environment(\.openWindow) private var openWindow
    @NSApplicationDelegateAdaptor(MacDelegate.self) private var delegate

    init() {
        // Geist Serif, Geist Sans and Prociono come with the design package; register them before anything draws.
        Theme.registerFonts()
        let session = AppSession(
            credentials: KeychainCredentialStore(), deviceName: Host.current().localizedName ?? "Mac")
        _session = State(initialValue: session)
        AlertDesk.shared.start(session)
    }

    var body: some Scene {
        // One mail window: it holds the live connection to the server, and a second would open another.
        Window("Usual Mail", id: "main") {
            Group {
                #if DEBUG
                    if LaunchOptions.current.sample {
                        SampleMailView(session: sampleSession)
                    } else {
                        mail.task { await LaunchOptions.current.pairIfAsked(session) }
                    }
                #else
                    mail
                #endif
            }
            .frame(minWidth: 820, minHeight: 560)
            .launchSize()
            // The design is light glass over a light wallpaper; a dark version comes later.
            .preferredColorScheme(.light)
            .appTextSize()
            .hearsSpeech()
        }
        // Pairing links (usualmail://pair, RootView's onOpenURL) come to this window, never a composer's, whether the
        // app was running or a link launched it.
        .handlesExternalEvents(matching: ["usualmail"])
        .windowStyle(.hiddenTitleBar)
        .windowBackgroundDragBehavior(.enabled)
        // The design's frame is a 14-inch MacBook Pro's window, 1512 × 982.
        .defaultSize(width: 1512, height: 982)
        .windowResizability(.contentMinSize)
        .commands { MailMenus() }
        // The app outlives this window, and may even start without it: a Mac that restarts brings the app back as it
        // was. So the app itself knows how to open it, for a pressed alert.
        .onChange(of: 0, initial: true) { AlertDesk.shared.showWindow = { openWindow(id: "main") } }

        // A window for each mail being written, over the mail window's own store (`ComposeDesk`).
        WindowGroup("Mail", id: ComposeWindow.id, for: ComposeTarget.self) { $target in
            ComposeWindow(target: target)
                .preferredColorScheme(.light)
                .appTextSize()
                .hearsSpeech()
        }
        .handlesExternalEvents(matching: [])
        .windowStyle(.hiddenTitleBar)
        .windowBackgroundDragBehavior(.enabled)
        .grownDefaultSize(ComposeWindow.size)
        .windowResizability(.contentMinSize)
        // What was being written is a draft on the server; an old window would come back without its mail window.
        .restorationBehavior(.disabled)

        // The mails that wait for an answer, one by one.
        Window("Answer One by One", id: AnswersWindow.id) {
            AnswersWindow()
                .preferredColorScheme(.light)
                .appTextSize()
                .hearsSpeech()
        }
        .handlesExternalEvents(matching: [])
        .windowStyle(.hiddenTitleBar)
        .windowBackgroundDragBehavior(.enabled)
        .grownDefaultSize(AnswersWindow.size)
        .windowResizability(.contentMinSize)
        .restorationBehavior(.disabled)
        // Only To reply's button opens it, not the Window menu.
        .commandsRemoved()
    }

    /// Pairing until the Mac is paired, then the mail.
    private var mail: some View {
        RootView(session: session)
            .onAppear { session.restore() }
    }

    #if DEBUG
        /// A session that is never paired, for the sample (`-UsualMailSample YES`).
        @State private var sampleSession = AppSession(
            credentials: MemoryCredentialStore(), databaseDirectory: nil, deviceName: "Sample", listens: false)
    #endif
}
