import Foundation
import Observation

#if os(macOS)
    import AppKit
#else
    import UIKit
#endif

/// Putting words on the system's pasteboard, for the person to paste elsewhere.
enum Pasteboard {
    @MainActor
    static func copy(_ text: String) {
        #if os(macOS)
            NSPasteboard.general.clearContents()
            NSPasteboard.general.setString(text, forType: .string)
        #else
            UIPasteboard.general.string = text
        #endif
    }

    /// Puts a one-time code on the pasteboard as a secret: for this device only (not Universal Clipboard), on the iPhone
    /// gone at `end`; on the Mac also marked concealed and transient (nspasteboard.org's types), so clipboard managers
    /// and history keep no copy. The Mac's pasteboard has no end of its own.
    @MainActor
    static func copySecret(_ code: String, until end: Date) {
        #if os(macOS)
            let item = NSPasteboardItem()
            item.setString(code, forType: .string)
            item.setString("", forType: NSPasteboard.PasteboardType("org.nspasteboard.ConcealedType"))
            item.setString("", forType: NSPasteboard.PasteboardType("org.nspasteboard.TransientType"))
            // Clears it, and keeps what follows on this Mac (the review of 2026-11-28).
            NSPasteboard.general.prepareForNewContents(with: .currentHostOnly)
            NSPasteboard.general.writeObjects([item])
        #else
            UIPasteboard.general.setItems(
                [["public.utf8-plain-text": code]], options: [.localOnly: true, .expirationDate: end])
        #endif
    }
}

/// A copy button's moment of "Copied": the words go on the pasteboard, `copied` is true for `shown`, and a copy made
/// meanwhile keeps it so for its own full moment.
@MainActor
@Observable
final class CopyFeedback {
    private(set) var copied = false

    /// How long "Copied" shows.
    static let shown: Duration = .seconds(2)

    @ObservationIgnored private var copies = 0
    @ObservationIgnored private let put: @MainActor (String) -> Void
    @ObservationIgnored private let pause: @Sendable (Duration) async throws -> Void

    init(
        put: @escaping @MainActor (String) -> Void = { Pasteboard.copy($0) },
        pause: @escaping @Sendable (Duration) async throws -> Void = { try await Task.sleep(for: $0) }
    ) {
        self.put = put
        self.pause = pause
    }

    /// Copies `text`, then says so for a moment.
    func copy(_ text: String) async {
        put(text)
        await show()
    }

    /// Says "Copied" for a moment, for words the caller put on the pasteboard its own way (`Pasteboard.copySecret`).
    func show() async {
        copies += 1
        let mine = copies
        copied = true
        try? await pause(Self.shown)
        if copies == mine { copied = false }
    }
}
