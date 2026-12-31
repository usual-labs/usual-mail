import AppKit
import SwiftUI
import Testing

@testable import UsualMailUI

/// A view in a window far off any screen, clicked through AppKit's own hit-testing, in the app's fonts, which the app
/// registers as it starts. The window has no title bar, since AppKit pulls one that has onto the screen, and says it is
/// key, as one clicked in is: a button in a window that isn't takes no first click.
@MainActor
final class ClickedWindow {
    let host: NSHostingView<AnyView>
    private let window: NSWindow

    /// With `own` false it only says it is key: made so, it would take the keyboard from another test's window, and
    /// another's from it.
    init(_ view: some View, width: CGFloat, height: CGFloat, own: Bool = true) {
        Theme.registerFonts()
        let frame = NSRect(x: -4_000, y: -4_000, width: width, height: height)
        window = KeyWindow(contentRect: frame, styleMask: [.borderless], backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        host = NSHostingView(rootView: AnyView(view))
        window.contentView = host
        if own { window.makeKeyAndOrderFront(nil) } else { window.orderFront(nil) }
        host.layoutSubtreeIfNeeded()
    }

    /// A click `x` and `y` points from the view's top left.
    func click(_ x: CGFloat, _ y: CGFloat) throws {
        for type in [NSEvent.EventType.leftMouseDown, .leftMouseUp] { try mouse(type, x, y) }
    }

    /// The same until `condition` holds, pressing again when nothing came of it. While the suites start, the main
    /// thread can stand still for seconds right after a press, and SwiftUI drops one that is torn in two like that.
    func click(_ x: CGFloat, _ y: CGFloat, until what: String, _ condition: () -> Bool) async throws {
        for _ in 0..<20 {
            try click(x, y)
            if try await holds(within: .milliseconds(500), every: .milliseconds(5), condition) { return }
        }
        try await waitUntil(what, condition)
    }

    /// One of the events of a click or a drag there.
    func mouse(_ type: NSEvent.EventType, _ x: CGFloat, _ y: CGFloat) throws {
        let point = host.convert(NSPoint(x: x, y: host.isFlipped ? y : host.bounds.height - y), to: nil)
        let event = try #require(
            NSEvent.mouseEvent(
                with: type, location: point, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime,
                windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1))
        window.sendEvent(event)
    }

    enum Key {
        case enter, escape, tab, space, down
        /// ⌘Return.
        case send
    }

    /// The key as the window's buttons take it by their shortcuts, one held down with `repeats`. Returns whether one did.
    @discardableResult
    func press(_ key: Key, repeats: Bool = false) throws -> Bool {
        window.performKeyEquivalent(with: try event(key, repeats: repeats))
    }

    /// The key as it reaches the field that has the keyboard, as the app's current event, which SwiftUI reads a
    /// field's keys from.
    func strike(_ key: Key) throws {
        let event = try event(key)
        let method = try #require(
            class_getInstanceMethod(NSApplication.self, #selector(getter: NSApplication.currentEvent)))
        let current: @convention(block) (AnyObject) -> NSEvent? = { _ in event }
        let before = method_setImplementation(method, imp_implementationWithBlock(current))
        defer { method_setImplementation(method, before) }
        window.sendEvent(event)
    }

    private func event(_ key: Key, repeats: Bool = false) throws -> NSEvent {
        let (character, code): (String, UInt16) =
            switch key {
            case .enter, .send: ("\r", 36)
            case .escape: ("\u{1b}", 53)
            case .tab: ("\t", 48)
            case .space: (" ", 49)
            case .down: (String(Character(Unicode.Scalar(NSDownArrowFunctionKey)!)), 125)
            }
        let flags: NSEvent.ModifierFlags =
            switch key {
            case .send: .command
            case .down: [.function, .numericPad]
            case .enter, .escape, .tab, .space: []
            }
        return try #require(
            NSEvent.keyEvent(
                with: .keyDown, location: .zero, modifierFlags: flags,
                timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil,
                characters: character, charactersIgnoringModifiers: character, isARepeat: repeats, keyCode: code))
    }

    /// Puts the keyboard in a field.
    func focus(_ field: NSView) { window.makeFirstResponder(field) }

    /// The text the keyboard writes in.
    var written: NSTextView? { window.firstResponder as? NSTextView }

    /// Types where the keyboard is.
    func type(_ text: String) {
        written?.insertText(text, replacementRange: NSRange(location: NSNotFound, length: 0))
    }

    /// The question that hangs on it.
    var question: NSWindow? { window.attachedSheet }

    /// The AppKit views of a kind in it, in the order they are nested.
    func views<Kind: NSView>(_ kind: Kind.Type) -> [Kind] {
        func every(_ view: NSView) -> [Kind] { (view as? Kind).map { [$0] } ?? view.subviews.flatMap(every) }
        return every(host)
    }

    /// Where a view in it stands, from its top left.
    func frame(of view: NSView) -> CGRect { view.convert(view.bounds, to: host) }

    /// Makes it as large as what it shows asks to be, as the window of a sheet is.
    func fit() {
        window.setContentSize(host.fittingSize)
        host.layoutSubtreeIfNeeded()
    }

    /// How tall everything that scrolls in it is, seen or not.
    var scrolledHeight: CGFloat { views(NSScrollView.self).first?.documentView?.frame.height ?? 0 }

    func close() {
        window.contentView = nil
        window.close()
    }

    /// Key though the tests' process is never the active app.
    private final class KeyWindow: NSWindow {
        override var canBecomeKey: Bool { true }
        override var isKeyWindow: Bool { true }
    }
}

/// From its making to its `end()` the tests' process says it is the active app, which it never is: a red button
/// (`.destructive`) takes no click in one that isn't. Every other test running meanwhile is told so too, so it is only
/// for one that is asked for by name.
@MainActor
struct ActiveApp {
    private let method: Method
    private let before: IMP

    init() throws {
        method = try #require(class_getInstanceMethod(NSApplication.self, #selector(getter: NSApplication.isActive)))
        let yes: @convention(block) (AnyObject) -> Bool = { _ in true }
        before = method_setImplementation(method, imp_implementationWithBlock(yes))
    }

    func end() { method_setImplementation(method, before) }
}
