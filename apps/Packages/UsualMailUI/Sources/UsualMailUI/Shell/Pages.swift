import SwiftUI
import UsualMailKit

/// The card's content for where the window is (`Navigation.place`), on the Mac and the iPhone alike: the page of the
/// stack showing, search over it, or the mail open in either. Outside the mail stack no profile is active
/// (`Navigation.activeProfile`): To reply, Pinned, Snoozed, the Inbox page and search over them take every inbox.
/// Over a list that shows mail of an inbox that stopped syncing, the notice that says so (`SyncNotice`), which stays
/// put while the list scrolls.
struct Pages: View {
    let session: AppSession
    let nav: Navigation
    /// The Feed's posts' messages, kept by the window.
    let feed: FeedPosts
    /// What the Feed shows as new and as seen, kept by the window.
    let feedSeen: FeedSeen
    /// The notification groups shown expanded, kept by the window.
    @Binding var expandedGroups: ExpandedGroups
    /// The list on show's kept place, for its scroll view (`keepsTopRow`, `ScrollPlaces.top`).
    let kept: KeptScroll
    /// The search page's query and answers, kept by the window.
    let search: SearchModel
    /// Rises each time the search field should take the focus again.
    let searchFocus: Int
    /// Reads a thread in the card.
    let read: (String) -> Void
    /// Search's second Esc, once its field is clear: the stack as it was.
    let leaveSearch: () -> Void
    /// Search's offer when asking needs the AI set up.
    let openAISettings: () -> Void
    /// The sync notice's button (`SyncNotice.Action`).
    let fixSync: @MainActor (SyncNotice.Action) -> Void
    /// Settings' Accounts tab took the sign-in it was opened for (`Navigation.accountsSignInStarted`).
    let accountsSignInStarted: @MainActor () -> Void
    /// Closes the open mail without animating (`Navigation.back`), for the iPhone's swipe back (`ReadingStack`).
    var swipeBack: @MainActor () -> Void = {}
    @Environment(MailStore.self) private var store

    var body: some View {
        let notice = SyncNotice.notice(for: SyncWarning.shown(nav: nav, inboxes: store.lists.inboxes))
        VStack(spacing: 0) {
            if let notice {
                SyncNoticeView(notice: notice, watched: watched(notice), dispatch: dispatch)
                    .id(notice.action)
                    .padding(.horizontal, Theme.page.leading)
                    .padding(.top, 16)
                    .transition(.blurReveal)
            }
            page
                .frame(maxHeight: .infinity, alignment: .top)
        }
        .animation(Motion.move, value: notice)
        // Which threads are in a Tasks row, for every task control under it (`TaskRowIndex`).
        .environment(
            \.taskRows,
            TaskRowIndex(
                store.lists, today: CalendarDay(store.now, in: .current), now: store.now, tasks: store.hasTasks))
    }

    /// What the sync notice's button does: the dashboard in the browser, Try again a request, the rest move the
    /// window (`Navigation.fixSync`).
    private var dispatch: SyncNoticeDispatch {
        let store = store
        return SyncNoticeDispatch(
            openURL: { Links.open($0) }, dashboardURL: { store.dashboardURL(inboxId: $0) },
            syncInbox: { try await store.apiClient.syncInbox(id: $0) }, navigate: fixSync)
    }

    /// The inbox Try again asks to sync, as the store has it now; nil for the other steps.
    private func watched(_ notice: SyncNotice) -> SyncSnapshot? {
        guard case .tryAgain(let inboxId) = notice.action, let inbox = store.lists.inbox(id: inboxId) else {
            return nil
        }
        return SyncSnapshot(inbox)
    }

    /// A list and the mail opened from it: on the iPhone, the mail over the list, which a swipe in from the left edge
    /// shows again (`ReadingStack`); on the Mac, one or the other.
    @ViewBuilder private func stacked(@ViewBuilder list: () -> some View) -> some View {
        #if os(iOS)
            ReadingStack(reading: nav.reading, back: swipeBack, list: list)
                .transition(.handOver)
        #else
            if let reading = nav.reading {
                ReadingView(threadID: reading)
                    .transition(.handOver)
            } else {
                list()
                    .transition(.handOver)
            }
        #endif
    }

    @ViewBuilder private var page: some View {
        let inboxId = nav.activeProfile
        switch nav.place {
        case .tab(.home):
            stacked {
                HomeView(inboxId: inboxId, open: read)
                    .environment(\.keptScroll, kept)
                    .checksForMail(inboxId)
            }
        case .screening:
            stacked {
                ScreeningView(inboxId: inboxId) { action, threadID in
                    Task { await store.perform(action, on: [threadID]) }
                } open: { id in
                    read(id)
                }
                .environment(\.keptScroll, kept)
                .checksForMail(inboxId)
            }
        case .tab(.reads):
            stacked {
                FeedView(inboxId: inboxId, posts: feed, seen: feedSeen, covered: nav.reading != nil, open: read)
                    .environment(\.keptScroll, kept)
                    // A pull shows the feed afresh, what was read meanwhile under the marker.
                    .checksForMail(inboxId) { feedSeen.newShowing() }
            }
        case .tab(.tasks):
            stacked {
                TasksView(inboxId: inboxId, open: read)
                    .environment(\.keptScroll, kept)
                    .checksForMail(inboxId)
            }
        case .tab(.notifications):
            stacked {
                NotificationsView(inboxId: inboxId, expanded: $expandedGroups, open: read)
                    .environment(\.keptScroll, kept)
                    .checksForMail(inboxId)
            }
        case .tab(let tab):
            // Receipts.
            stacked {
                CategoryListView(tab: tab, inboxId: inboxId, open: read)
                    .environment(\.keptScroll, kept)
                    .checksForMail(inboxId)
                    .id(tab)
            }
        case .inbox:
            stacked {
                InboxView(inboxId: inboxId, top: kept.places.top(kept.key), open: read)
                    .checksForMail(inboxId)
            }
        case .toReply, .pinned, .snoozed:
            stacked {
                RailListView(place: nav.place, inboxId: inboxId, open: read)
                    .environment(\.keptScroll, kept)
                    .checksForMail(inboxId)
                    .id(nav.place)
            }
        case .settings:
            SettingsView(
                session: session, tab: nav.settingsTab, inboxId: inboxId, accountsSignIn: nav.accountsSignIn,
                accountsSignInStarted: accountsSignInStarted
            )
            .transition(.handOver)
        case .search:
            stacked {
                SearchView(
                    model: search, inboxId: inboxId, focusRequest: searchFocus, open: read, leave: leaveSearch,
                    openAISettings: openAISettings
                )
            }
        }
    }
}

extension View {
    /// A list that checks for new mail when pulled down (`MailStore.checkForMail`): the inbox of the profile showing,
    /// or every inbox, synced from its mailbox and everything fetched again, then `pulled`. On the iPhone with a finger,
    /// the spinner showing until the server has answered; on the Mac with two fingers on the trackpad (`ListPull`),
    /// "Checking for mail…" at the top of the list until then.
    func checksForMail(_ inboxId: String?, pulled: (@MainActor () -> Void)? = nil) -> some View {
        modifier(ChecksForMail(inboxId: inboxId, pulled: pulled))
    }
}

/// The pull, and after one that couldn't reach the server, why, at the top of the list for a few seconds (and spoken to
/// VoiceOver), so a pull never ends without a word: the store's problems aren't shown in the window (apps.md, "Not
/// done"). One capsule says one thing at a time (`TopWord`): on the Mac a check under way, then a pull's words, then
/// why the server couldn't be reached; the Feed's new posts give way to it (`topWord` in the environment).
private struct ChecksForMail: ViewModifier {
    let inboxId: String?
    let pulled: (@MainActor () -> Void)?
    @Environment(MailStore.self) private var store
    @State private var unreached: String?
    /// A pull's check still waiting on the server (the Mac's: the iPhone's control shows its own): a pull meanwhile
    /// asks nothing more.
    @State private var checking = false
    /// What a pull says at the top before it checks (the Mac's).
    @State private var pulling: String?

    func body(content: Content) -> some View {
        let top = TopWord.shown(checking: checking, pulling: pulling, unreached: unreached)
        pulls(content)
            .environment(\.topWord, top)
            .overlay(alignment: .top) {
                // Animated here only: the list under it (the Feed shown afresh) keeps its own (the final check).
                ZStack {
                    if let top {
                        TopWordView(word: top)
                            .padding(.horizontal, 16)
                            .padding(.top, TopWord.inset)
                            .onTapGesture {
                                guard case .unreached = top else { return }
                                withAnimation(Motion.move) { unreached = nil }
                            }
                            .transition(.blurReveal)
                    }
                }
                .animation(Motion.reveal, value: top)
            }
            .task(id: unreached) {
                guard unreached != nil else { return }
                // A newer pull's words cancel this wait; they aren't taken away by it.
                guard (try? await Task.sleep(for: .seconds(5))) != nil else { return }
                withAnimation(Motion.move) { unreached = nil }
            }
    }

    @ViewBuilder private func pulls(_ content: Content) -> some View {
        #if os(iOS)
            content.refreshable { await check() }
        #else
            content
                .pullsToCheck(checking: checking, words: $pulling) {
                    guard !checking else { return }
                    checking = true
                    unreached = nil
                    AccessibilityNotification.Announcement(TopWord.checkingAnnouncement).post()
                    Task {
                        await check()
                        checking = false
                    }
                }
        #endif
    }

    private func check() async {
        let words = await store.checkForMail(inboxId: inboxId)
        pulled?()
        if let words { AccessibilityNotification.Announcement(words).post() }
        withAnimation(Motion.move) { unreached = words }
    }
}
