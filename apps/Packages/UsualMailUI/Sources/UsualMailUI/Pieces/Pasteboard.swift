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

    /// Puts a one-time code or a sign-in link on the pasteboard as a secret: for this device only (not Universal
    /// Clipboard), gone at `end`; on the Mac also marked concealed and transient (nspasteboard.org's types), so clipboard
    /// managers and history keep no copy. The iPhone's pasteboard ends it itself; the Mac's has no end of its own, so it
    /// is cleared at `end` unless something else was copied since (the review of 2026-12-01).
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
            let written = NSPasteboard.general.changeCount
            Task {
                await clearAtEnd(
                    written: written, end: end, now: Date(), changeCount: { NSPasteboard.general.changeCount },
                    clear: { NSPasteboard.general.clearContents() })
            }
        #else
            UIPasteboard.general.setItems(
                [["public.utf8-plain-text": code]], options: [.localOnly: true, .expirationDate: end])
        #endif
    }
}

extension Pasteboard {
    /// Waits until `end`, then clears the pasteboard if it still holds what was written when its change count was
    /// `written`: a copy made since keeps its own.
    @MainActor
    static func clearAtEnd(
        written: Int, end: Date, now: Date,
        sleep: (Duration) async -> Void = { try? await Task.sleep(for: $0) },
        changeCount: () -> Int, clear: () -> Void
    ) async {
        await sleep(.seconds(max(0, end.timeIntervalSince(now))))
        if changeCount() == written { clear() }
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
