import SwiftUI
import UsualMailKit

/// Settings' choice of what swiping does on Home, Receipts, Notifications and the Feed, each way (`SwipeList`,
/// `SwipeAction`; the owner's words of 2026-11-25, "these settings should be changable in settings", and of
/// 2026-11-27, "they need to be changeable into the settings"): a section of the Appearance tab per list, in the
/// card's order of tabs, a row a way, the system's menu at its right. On the iPhone and, since the owner's words of
/// 2026-12-01 ("user can swipe with trackpad"), on the Mac, each kept on its own device.
struct SwipeSettings: View {
    @Environment(MailStore.self) private var store

    var body: some View {
        // Tasks only on a server that has them.
        let lists = SwipeList.allCases.filter { $0 != .tasks || store.hasTasks }
        ForEach(lists) { list in
            let last = list == lists.last
            SettingsView.group(
                list.title,
                footer: [list.footer]
                    + (last ? ["These choices stay on \(SettingsWords.device). \(SwipeWords.how)"] : [])
            ) {
                SwipeChoice(list: list, side: .left)
                SwipeChoice(list: list, side: .right)
            }
        }
    }
}

/// One way's choice for one list.
private struct SwipeChoice: View {
    let list: SwipeList
    let side: SwipeDrag.Side
    @AppStorage private var action: SwipeAction

    init(list: SwipeList, side: SwipeDrag.Side) {
        self.list = list
        self.side = side
        _action =
            side == .left
            ? AppStorage(wrappedValue: list.leftDefault, list.leftKey)
            : AppStorage(wrappedValue: list.rightDefault, list.rightKey)
    }

    var body: some View {
        Picker(selection: $action) {
            ForEach(SwipeAction.allCases) { option in
                Text(verbatim: option.title).tag(option)
            }
        } label: {
            Text(verbatim: side == .left ? "Swipe left" : "Swipe right")
                .foregroundStyle(Theme.ink)
        }
        .pickerStyle(.menu)
        .tint(Theme.secondary)
    }
}

/// How a swipe is made, on this device.
enum SwipeWords {
    #if os(iOS)
        static let how = "Swipe a row with your finger."
    #else
        static let how = "Swipe a row with two fingers on the trackpad, or one on a Magic Mouse."
    #endif
}
