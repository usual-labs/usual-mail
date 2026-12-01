import SwiftUI
import UsualMailKit

/// A tab of categories as a list (Receipts: invoices and receipts, owner's request of 2026-11-18; Feed shows its
/// newsletters as posts instead, `FeedView`, and Notifications its notifications in sections, `NotificationsView`): its
/// mail with Home's row and Home's look; Receipts' rows say how much, to or from whom and what for (`PaymentWords`). The
/// Figma frames for these tabs ("MacBook Pro 14" - 2 and - 4) show only the tab chosen over Home's card, so Home's
/// layout stands. Clicking a row opens the mail page. A row swiped either way (a finger on the iPhone, the Mac's
/// trackpad) does what Settings says for the tab (`SwipeList(tab)`; Receipts: by default left marks it seen, right archives it).
///
/// What is new and what has been seen (the owner's words of 2026-11-29: "first we will bring everything which is not
/// read, sorted by date, and then … all the stuff which are read, but sorted by date"): the unread rows under Home's
/// "New", then the read ones under "Seen", each newest first, an empty section left out, as Home's. A read row is
/// dimmed as a seen Notifications row is (`HomeItem`'s `dimsWhenRead`), without the seen tick. Marking a row seen or
/// unseen (a swipe, the menu, reading the mail) moves it to the other section at once: the person did it.
struct CategoryListView: View {
    let tab: Tab
    /// The inbox the profile switch picked, or nil for every inbox.
    let inboxId: String?
    let open: (String) -> Void
    @Environment(MailStore.self) private var store

    var body: some View {
        // At the store's now: a snoozed thread comes back when the store re-reads the copy at its time.
        let list = CategoryList(store.lists, tab: tab, inbox: inboxId, now: store.now)
        let split = list.split
        let rows = TitledRows([(title: "New", rows: split.new), (title: "Seen", rows: split.seen)])
        ScrollView {
            // Lazy, so a tab with hundreds of threads builds only the rows near the screen (as Home's); one stack of
            // titles and rows, so its kept place is a row (`keepsTopRow`).
            LazyVStack(alignment: .leading, spacing: 24) {
                TitledRowsContent(rows: rows) { thread in
                    HomeItem(
                        thread: thread, inbox: store.lists.inbox(id: thread.inboxId),
                        words: CategoryList.words(for: thread, on: tab), dimsWhenRead: true
                    ) { open(thread.id) }
                    // A swipe either way (iPhone or trackpad) does what Settings says for the tab (`SwipeList(tab)`).
                    .swipes(SwipeList(tab), [thread])
                }
                if list.threads.isEmpty && store.hasLoadedFromDisk {
                    Text(verbatim: CategoryList.emptyWords(for: tab))
                        .font(Theme.sans(12))
                        .foregroundStyle(Theme.sectionTitle)
                        .frame(maxWidth: .infinity)
                        .padding(.top, 8)
                        .revealOnAppear()
                        .id(ListRowID.words("empty"))
                }
                if let note = AIWords.note(status: store.aiStatus, threads: list.threads) {
                    Text(verbatim: note)
                        .font(Theme.sans(10))
                        .foregroundStyle(Theme.time)
                        .multilineTextAlignment(.center)
                        .frame(maxWidth: .infinity)
                        .padding(.top, 8)
                        .revealOnAppear(delay: Motion.longestWait)
                        .id(ListRowID.words("note"))
                }
            }
            .scrollTargetLayout()
            .padding(Theme.page)
            .animation(Motion.move, value: rows.ids)
        }
        .scrollIndicators(.never)
        .revealsFirstScreen(hasRows: !rows.items.isEmpty)
        // Back at the row that was at the top, coming back to the mail stack or from a mail (`ScrollPlaces`).
        .keepsTopRow(rows.ids)
    }
}
