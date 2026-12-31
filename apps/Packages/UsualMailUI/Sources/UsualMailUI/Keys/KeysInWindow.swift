import SwiftUI
import UsualMailKit

#if os(macOS)
    import AppKit

    /// The mail window's keys (`MailKey`): one press moves through a list and sorts what is chosen, or the open mail. Its
    /// menus answer the same mail. Apart from the window's own body, which a key moving down a list shouldn't draw again.
    struct KeysInWindow: ViewModifier {
        @Binding var nav: Navigation
        let cursor: ListCursor
        let picks: ListPicks
        let act: (ActionInput, String) -> Void
        let openSearch: () -> Void
        @Environment(MailStore.self) private var store
        @Environment(\.compose) private var compose
        @Environment(SpokenReplies.self) private var spoken: SpokenReplies?
        @Environment(\.openPapers) private var openPapers
        @Environment(\.taskRows) private var taskRows
        @AppStorage(KeySettings.letters) private var letters = true
        @State private var desk = KeyDesk()
        @State private var scroller = KeyScroller()

        func body(content: Content) -> some View {
            content
                .environment(\.listCursor, cursor)
                .environment(\.showKeys, ShowKeysAction { desk.panel = .keys })
                .focusedSceneValue(\.mailCommands, hand.commands)
                .background {
                    KeyWatch { press, window in
                        hand.hear(press) { scroller.scroll($0, in: window) }
                    } touched: {
                        _ = scroller.scroll(nil, in: $0)
                    }
                }
                .overlay {
                    KeysPanel(desk: desk, tasks: store.hasTasks, writes: compose != nil) { hand.snooze($0) }
                }
                .onChange(of: nav) { old, new in
                    desk.panel = nil
                    if let id = new.reading, id != old.reading { cursor.opened(id) }
                }
                #if DEBUG
                    .modifier(KeysAtLaunch())
                #endif
        }

        private var hand: KeyHand {
            KeyHand(
                nav: $nav, store: store, cursor: cursor, picks: picks, desk: desk, taskRows: taskRows, letters: letters,
                compose: compose, spoken: spoken, openPapers: openPapers, act: act, openSearch: openSearch,
                beep: { NSSound.beep() })
        }
    }
#endif

/// Shows the list of the keys, from Settings and the Help menu.
struct ShowKeysAction {
    let show: @MainActor () -> Void

    @MainActor
    func callAsFunction() { show() }
}

extension EnvironmentValues {
    /// Nil where the window hears no keys.
    @Entry var showKeys: ShowKeysAction? = nil
}

extension View {
    /// The tooltip of a control a letter does the work of: "Archive (E)" while the letters are on (`KeySettings`).
    func keyTooltip(_ title: String?, _ letter: String?, menu: String? = nil, edge: Edge = .bottom) -> some View {
        modifier(KeyTooltip(title: title, letter: letter, menu: menu, edge: edge))
    }
}

private struct KeyTooltip: ViewModifier {
    let title: String?
    let letter: String?
    let menu: String?
    let edge: Edge
    @AppStorage(KeySettings.letters) private var letters = true

    func body(content: Content) -> some View {
        content.tooltip(title.map { KeyWords.hint($0, letter, menu: menu, letters: letters) }, edge: edge)
    }
}

#if os(macOS)
    /// Settings' Keys section, on the Mac.
    struct KeysSection: View {
        @AppStorage(KeySettings.letters) private var letters = true
        @Environment(\.showKeys) private var showKeys

        static let note =
            "E archives, B snoozes, J and K go to the next mail and back: Gmail's letters. Off, the arrows, Return, Space "
            + "and Esc still work, and so do the menus' shortcuts."

        var body: some View {
            SettingsView.group("Keys", footer: [Self.note]) {
                Toggle("Sort mail with single letters", isOn: $letters)
                    .rowSwitch()
                    .foregroundStyle(Theme.ink)
                    .pointer()
                if let showKeys {
                    Button("Show the keys") { showKeys() }
                        .borderedButton()
                        .tint(Theme.ink)
                        .pointer()
                }
            }
        }
    }
#endif
