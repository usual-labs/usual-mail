import SwiftUI
import UsualMailKit

/// The accordion under a sender line (the owner's request of 2026-12-05, like Apple Mail's "Details" in this app's
/// type): a label column (From, To, Cc, Bcc, Date, Inbox, List) and what each says (`MessageDetailsWords`). A long list
/// of people shows its first few and "and N more", which opens the rest. Each address copies from its menu (a long
/// press on the iPhone, a right click on the Mac); the person's own address says "you".
struct MessageDetails: View {
    let message: Message
    let inbox: Inbox?
    /// The lines whose people all show, after "and N more" was pressed.
    @State private var opened: Set<MessageDetailsWords.Field> = []
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(MailStore.self) private var store

    var body: some View {
        Grid(alignment: .leadingFirstTextBaseline, horizontalSpacing: 12, verticalSpacing: 6) {
            // "you" on any of the person's inboxes' addresses, not only this one's.
            let mine = store.lists.inboxes.map(\.address)
            ForEach(MessageDetailsWords.rows(for: message, inbox: inbox, ownAddresses: mine)) { row in
                GridRow {
                    Text(verbatim: row.field.title)
                        .font(Theme.sans(12))
                        .foregroundStyle(Theme.time)
                        .gridColumnAlignment(.leading)
                    value(row)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
        }
        // Under the sender's words, past the picture.
        .padding(.leading, Avatar.side + 8)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder
    private func value(_ row: MessageDetailsWords.Row) -> some View {
        if let words = row.words {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                if row.field == .inbox, let inbox { Icon(inbox.icon).view(size: 12, tint: Theme.secondary) }
                Text(verbatim: words)
                    .font(Theme.sans(12))
                    .foregroundStyle(Theme.body)
                    // Selectable on the Mac, where a click on the "and N more" beside it still lands
                    // (`MessageDetailsHostedTests`). Not on the iPhone, where selection took its taps (known-issues.md);
                    // there the Inbox and List lines copy from their menus.
                    #if os(macOS)
                        .textSelection(.enabled)
                    #endif
            }
            #if os(iOS)
                .contextMenu {
                    if row.field == .inbox, let inbox { CopyAddress(email: inbox.address) }
                    if row.field == .list {
                        Button("Copy List ID", systemImage: "doc.on.doc") { Pasteboard.copy(words) }
                    }
                }
            #endif
        } else {
            let split = MessageDetailsWords.split(row.people.count, all: opened.contains(row.field))
            VStack(alignment: .leading, spacing: 4) {
                ForEach(Array(row.people.prefix(split.shown).enumerated()), id: \.offset) { _, person in
                    PersonLine(person: person)
                }
                if split.hidden > 0 {
                    Button {
                        withAnimation(DetailsToggle.animation(reduceMotion: reduceMotion)) {
                            _ = opened.insert(row.field)
                        }
                    } label: {
                        MoreLabel(words: MessageDetailsWords.more(split.hidden))
                    }
                    .buttonStyle(PlainControlStyle())
                    .accessibilityHint("Shows everyone on this line.")
                    .layoutMark(.detailsMore)
                }
            }
        }
    }
}

/// One person: their name in ink and the address after it in grey, or the address alone; "you" for the person's own.
private struct PersonLine: View {
    let person: MessageDetailsWords.Person

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Group {
                if let name = person.name {
                    Text(
                        "\(Text(verbatim: name).foregroundStyle(Theme.ink)) \(Text(verbatim: person.email).foregroundStyle(Theme.secondary))"
                    )
                } else {
                    Text(verbatim: person.email).foregroundStyle(Theme.ink)
                }
            }
            .font(Theme.sans(12))
            if person.isYou {
                Text(verbatim: "you")
                    .font(Theme.sans(10))
                    .foregroundStyle(Theme.secondary)
                    .padding(.horizontal, 5)
                    .padding(.vertical, 1)
                    .background(Color.black.opacity(0.06), in: Capsule())
                    .fixedSize()
            }
        }
        .contentShape(Rectangle())
        #if os(iOS)
            // A little room around the lifted line, so its first letter isn't cut.
            .contentShape(.contextMenuPreview, RoundedRectangle(cornerRadius: 8).inset(by: -6))
        #endif
        .contextMenu { CopyAddress(email: person.email) }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(person.spoken)
        .accessibilityAddTraits(.isStaticText)
        .accessibilityAction(named: "Copy Address") { Pasteboard.copy(person.email) }
    }
}

/// "Copy Address", in an address's menu.
private struct CopyAddress: View {
    let email: String

    var body: some View {
        Button("Copy Address", systemImage: "doc.on.doc") { Pasteboard.copy(email) }
    }
}

/// "and 4 more": grey, darker under the pointer.
private struct MoreLabel: View {
    let words: String
    @Environment(\.isControlHovered) private var hovered

    var body: some View {
        Text(verbatim: words)
            .font(Theme.sans(12))
            .foregroundStyle(hovered ? Theme.ink : Theme.secondary)
            .contentShape(Rectangle())
    }
}

/// The disclosure at a sender line's end: the design's grey chevron, pointing down while the details are closed and up
/// while they are open. It turns with the accordion, or, with Reduce Motion, simply changes.
struct DetailsChevron: View {
    let expanded: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        Icon.expand.view(size: 16)
            .rotationEffect(.degrees(expanded ? 180 : 0))
            .animation(reduceMotion ? nil : Motion.move, value: expanded)
            .accessibilityHidden(true)
    }
}

/// The details' button words, shared by a whole sender line and a chevron alone.
enum DetailsToggle {
    /// VoiceOver's value for the control: whether the details show.
    static func state(_ expanded: Bool) -> String { expanded ? "Expanded" : "Collapsed" }
    static func hint(_ expanded: Bool) -> String {
        expanded ? "Hides the details." : "Shows who it was sent to, when, and which inbox got it."
    }
    /// The tooltip on the Mac.
    static func help(_ expanded: Bool) -> String { expanded ? "Hide details" : "Show details" }

    /// The accordion's movement: the page's spring, or with Reduce Motion a quick fade with no spring.
    static func animation(reduceMotion: Bool) -> Animation {
        reduceMotion ? .easeOut(duration: 0.15) : Motion.move
    }
}

extension View {
    /// The details' control's words for VoiceOver and the pointer, on the button that opens and closes them.
    func detailsToggle(_ expanded: Bool) -> some View {
        accessibilityValue(DetailsToggle.state(expanded))
            .accessibilityHint(DetailsToggle.hint(expanded))
            .help(DetailsToggle.help(expanded))
    }
}
