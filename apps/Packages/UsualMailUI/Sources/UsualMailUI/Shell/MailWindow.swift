#if os(macOS)
    import SwiftUI
    import UsualMailKit

    /// The paired window, as the design lays it out: the rail on the left, the top row and the card in a 700-point column
    /// in the middle (900 on the classic inbox and search, `MailLayout`), an empty column on the right, all over the
    /// wallpaper. Each sidebar destination is its own stack (`Navigation`). While
    /// the first run isn't done it shows the onboarding session's steps over the whole window instead
    /// (`Onboarding.isNeeded`: no inbox, no AI key, or the first run unfinished on this Mac). It starts the store (the
    /// copy on disk, a refresh, the server's events), which goes on when the window closes, for the alerts
    /// (`AlertDesk`).
    struct MailWindow: View {
        let session: AppSession
        @Environment(MailStore.self) private var store
        @Environment(\.speechListener) private var listener
        /// The window is the key window of the app in front.
        @Environment(\.appearsActive) private var appearsActive
        /// Given only in the sample a person looks around in, whose marker leaves it (`SampleMarker`).
        @Environment(\.sampleExit) private var sampleExit
        /// Opens a composer, a window of its own (`ComposeWindow`).
        @Environment(\.openWindow) private var openWindow
        @Environment(\.dynamicTypeSize) private var textSize
        /// The stack showing, what each holds (the mail stack's profile among it), and search over it.
        @State private var nav = LaunchOptions.current.navigation
        /// The Tasks row index, built once per change of the copy or the day (`TaskRowIndexing`).
        @State private var taskRowCache = TaskRowIndex.Cache()
        /// The Feed's posts' messages, kept while the window is open.
        @State private var feed = FeedPosts()
        /// What the Feed shows as new and as seen, kept while the window is open, so it comes back from a mail as it was.
        @State private var feedSeen = FeedSeen()
        /// How the app, or this window, goes out of front and comes back, for the store and the Feed (`Comeback`).
        @State private var comeback = Comeback()
        /// The notification groups shown expanded, kept while the window is open, so coming back from a mail finds them so.
        @State private var expandedGroups = ExpandedGroups()
        /// Where each stack's list was scrolled to, so coming back to it or from a mail finds it there.
        @State private var scrolls = ScrollPlaces()
        /// The row the keys are on (`KeysInWindow`).
        @State private var cursor = ListCursor()
        /// The rows picked in the list on show, to do one thing to all of them.
        @State private var picks = ListPicks()
        /// A mail row being dragged, for the rail's drop targets (`RailDrop`).
        @State private var drag = MailDragState()
        /// The search page's query and answers, kept while the window is open, so coming back from a mail finds them.
        @State private var search = LaunchOptions.current.searchModel()
        /// Rises with each ⌘K, to give the search field the focus again.
        @State private var searchFocus = 0
        /// The window's size, for the tone of what lies on the wallpaper.
        @State private var windowSize = CGSize.zero
        /// The reply being said aloud, and how tall its card is.
        @State private var spoken: SpokenReplies
        @State private var spokenHeight: CGFloat = 0

        /// `spoken`: the tests' own.
        init(session: AppSession, spoken: SpokenReplies? = nil) {
            self.session = session
            _spoken = State(initialValue: spoken ?? SpokenReplies())
        }

        typealias Stage = MailStage

        @MainActor
        static func stage(_ store: MailStore, onboarding: Bool) -> Stage {
            MailStage.showing(store, onboarding: onboarding)
        }

        var body: some View {
            let stage = Self.stage(store, onboarding: Onboarding.isNeeded(store))
            ZStack {
                switch stage {
                case .waiting:
                    Color.clear
                case .onboarding:
                    OnboardingView(session: session)
                        .transition(.blurReveal)
                case .mail:
                    mail
                        .transition(.blurReveal)
                }
            }
            .background { Wallpaper().ignoresSafeArea() }
            .animation(Motion.move, value: stage)
            .environment(\.senderPictures, store.senderPictures)
            .onAppear { AlertDesk.shared.follow(store) }
            // Closed with a mail open: nobody reads it any more, and what comes to it is unread.
            .onDisappear { Task { await store.open(threadID: nil) } }
        }

        /// The rail, the tabs and the card.
        private var mail: some View {
            GeometryReader { geometry in
                let layout = MailLayout(size: geometry.size, wide: nav.wide, growth: TextSize.growth(textSize))
                HStack(alignment: .top, spacing: MailLayout.gap) {
                    Rail(
                        place: nav.place, mark: nav.profileMark, inboxes: store.lists.inboxes, counts: store.counts,
                        drafts: store.lists.drafts(inbox: nil).count, room: layout.railRoom, window: geometry.size,
                        chooseProfile: { id in withAnimation(Motion.move) { nav.choose(profile: id) } }
                    ) { target in
                        withAnimation(Motion.move) { nav.press(target) }
                        if target == .search { searchFocus += 1 }
                    }
                    .padding(.leading, layout.railInset)
                    .frame(width: layout.side, alignment: .leading)
                    // Above the card, so the rail's tooltips aren't covered, nor the rail open over the card's edge in a
                    // narrow window.
                    .zIndex(2)
                    VStack(spacing: MailLayout.gap) {
                        bar(namesSettingsTabs: SettingsTab.showsNames(cardWidth: layout.center, at: textSize))
                            .zIndex(1)
                        Card {
                            // What lies over its foot hides no last line.
                            content.safeAreaPadding(.bottom, footRoom)
                        }
                        .overlay(alignment: .bottom) {
                            VStack(spacing: 8) {
                                SendStrip()
                                UndoStrip()
                                SampleMarker()
                                SpokenReplyCard(spoken: spoken)
                                    .onGeometryChange(for: CGFloat.self) {
                                        $0.size.height
                                    } action: {
                                        spokenHeight = $0
                                    }
                                    .padding(.horizontal, 16)
                            }
                            .trackpadSwipeShield()
                            .padding(.bottom, 20)
                            .animation(Motion.move, value: spoken.reply == nil)
                        }
                    }
                    .frame(width: layout.center)
                    // The newest one-time code's pill, in the window's header: centred over the card, in the room
                    // above the row of tabs (`CodePill`, the owner's request of 2026-11-28).
                    .overlay(alignment: .top) {
                        Color.clear
                            .frame(height: ControlSize.height)
                            .codePill(store.recentPill, ends: store.recentCodeEnd, open: openCode)
                            .barTextSize()
                            .offset(y: -(layout.top + ControlSize.height) / 2)
                            .environment(\.railWindow, geometry.size)
                    }
                    // Across from search: writing a mail.
                    WriteButton(inboxId: nav.activeProfile)
                        .frame(width: layout.side, alignment: .leading)
                }
                .padding(.top, layout.top)
                .frame(width: geometry.size.width, height: geometry.size.height, alignment: .top)
                // Settings' preview of the background takes the window's shape.
                .environment(\.windowSize, geometry.size)
                .overlay(alignment: .bottomTrailing) {
                    // In the right column, where there is room for it.
                    if layout.side >= 120 {
                        ActivityNote(window: geometry.size)
                            .frame(maxWidth: layout.side - 24, alignment: .trailing)
                            .padding(20)
                    }
                }
            }
            .ignoresSafeArea()
            .modifier(AlertsInWindow(nav: $nav))
            .modifier(
                KeysInWindow(
                    nav: $nav, cursor: cursor, picks: picks, act: { action, threadID in act(action, on: threadID) },
                    openSearch: openSearch)
            )
            .modifier(PicksInWindow(picks: picks, nav: nav))
            .modifier(SendersInWindow(nav: $nav))
            .modifier(RulesInWindow(nav: $nav))
            .modifier(PapersInWindow())
            .environment(\.compose, compose)
            .environment(spoken)
            .environment(\.answerAll, answerAll)
            .environment(\.railWindow, windowSize)
            // For what the modifiers above open over the window.
            .environment(\.windowSize, windowSize)
            .onGeometryChange(for: CGSize.self) {
                $0.size
            } action: {
                windowSize = $0
            }
            .task(id: store.hasLoadedFromDisk) {
                guard store.hasLoadedFromDisk else { return }
                if let target = LaunchOptions.current.compose, store.canWrite { openComposer(target) }
                if LaunchOptions.current.answersAll { answerAll?(ToReplyList(store.lists, inbox: nil).mine(in: store)) }
            }
            .task(id: store.draftsAnswers) { await spoken.getReady(for: store, by: listener) }
            .environment(drag)
            .background {
                // ⌘K: search, its field ready.
                Button("") { openSearch() }
                    .keyboardShortcut("k", modifiers: .command)
                    .buttonStyle(.plain)
                    .opacity(0)
                    .frame(width: 0, height: 0)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
            // Another tab or profile in the mail stack starts its list at the top, as before; the other lists stay where
            // they were left (`ScrollPlaces`).
            // Which threads are in a Tasks row, for every task control in the window.
            .modifier(TaskRowIndexing(cache: taskRowCache))
            .onChange(of: nav.mailPlace) { old, _ in
                scrolls.forget(scrollKey(old, profile: nav.profile))
                // The Feed chosen again is shown afresh, as it starts at the top.
                feedSeen.newShowing()
            }
            // The Tasks tab gone with the server's Tasks: off it, to Updates.
            .onChange(of: store.hasTasks) { _, tasks in
                if !tasks { nav.tasksGone() }
            }
            .onChange(of: nav.profile) { old, _ in
                scrolls.forget(scrollKey(nav.mailPlace, profile: old))
                feedSeen.newShowing()
            }
            // Back after five minutes with the app, or this window, not in front: refreshed, the Feed shown afresh.
            .onChange(of: appearsActive) { _, now in
                comeback.mac(active: now, at: Date(), store: store, feed: feedSeen)
            }
            // The Mac asleep is away too, and waking it connects again, even if the window stayed the key one.
            .modifier(
                SleepAndWake(
                    sleeps: { comeback.macSleeps(at: Date()) },
                    wakes: { comeback.macWoke(at: Date(), active: appearsActive, store: store, feed: feedSeen) })
            )
            .onChange(of: nav.reading) { _, id in
                if id == nil { Task { await store.open(threadID: nil) } }
            }
        }

        /// Writes a mail, a reply by voice first (`SpokenReplies`); nil where nothing can be written.
        private var compose: ComposeAction? {
            guard store.canWrite else { return nil }
            return ComposeAction { spoken.ask($0, in: store, by: listener, open: openComposer) }
        }

        /// Opens a composer. A mail that is being answered in the window for answering one by one, or went out from there
        /// and was taken back, shows there.
        private func openComposer(_ target: ComposeTarget) {
            guard let session = ComposeDesk.shared.session else {
                return openWindow(id: ComposeWindow.id, value: target)
            }
            Task {
                if await session.take(target) {
                    openWindow(id: AnswersWindow.id)
                } else {
                    openWindow(id: ComposeWindow.id, value: target)
                }
            }
        }

        /// How much of the card's foot is covered as long as it is: by the sample's marker, or a reply being said.
        private var footRoom: CGFloat {
            max(
                sampleExit == nil ? 0 : SampleMarker.room(at: textSize),
                spoken.reply == nil ? 0 : spokenHeight + 32)
        }

        /// Opens that window, or brings it forward.
        private var answerAll: AnswerAllAction? {
            guard store.canWrite else { return nil }
            let open = openWindow
            return AnswerAllAction { items in
                ComposeDesk.shared.answer(items)
                open(id: AnswersWindow.id)
            }
        }

        /// The row above the card (`WindowBar`).
        private func bar(namesSettingsTabs: Bool) -> some View {
            WindowBar(
                nav: $nav, screeningCount: screeningCount, namesSettingsTabs: namesSettingsTabs, back: back,
                act: { action, threadID in act(action, on: threadID) })
        }

        /// Reads a thread in the card.
        private func read(_ threadID: String) {
            withAnimation(Motion.move) { nav.open(threadID) }
        }

        /// The code pill's "Open the mail" (`Navigation.openCode`).
        private func openCode(_ threadID: String) {
            withAnimation(Motion.move) { nav.openCode(threadID) }
        }

        /// Search's second Esc, once its field is clear: the stack as it was.
        private func leaveSearch() {
            withAnimation(Motion.move) { nav.leaveSearch() }
        }

        /// ⌘K: search over the stack, its field given the focus; from a mail read from the results, back to them.
        private func openSearch() {
            withAnimation(Motion.move) { nav.openSearch() }
            searchFocus += 1
        }

        /// Search's offer when asking needs the AI set up: the Settings stack on its AI tab. ⌘K finds search again.
        private func openAISettings() {
            withAnimation(Motion.move) { nav.openSettings(.ai) }
        }

        /// The mail page's back and Esc: back to the list; search's capsule, and its second Esc: the stack as it was.
        private func back() {
            withAnimation(Motion.move) { nav.back() }
        }

        /// Does what the person chose to the open mail. The card goes back to the list it was opened from (Home, Feed,
        /// Receipts, Notifications, the classic inbox, To reply, Pinned, Snoozed), where the undo strip says what
        /// happened.
        /// The bar's buttons and the More menu: "Not a task" on every thread of the open mail's Tasks row, as its
        /// check; everything else, Archive included, on the mail alone (`TaskRules.together`).
        private func act(_ action: ActionInput, on threadID: String) {
            let index = taskRowCache.index(of: store, today: CalendarDay(store.now, in: .current))
            act(action, on: TaskRules.together(action, on: threadID, index: index))
        }

        /// Back to the list, then the action on every thread named, as one action with its undo strip. On more than one
        /// (a task's check, "Not a task" on its row), a refusal because one of them changed elsewhere says so plainly.
        private func act(_ action: ActionInput, on threadIDs: [String]) {
            back()
            Task { await store.perform(action, together: threadIDs) }
        }

        /// The server's count when the Mac has one, else what the copy holds, in the mail stack's profile.
        private var screeningCount: Int {
            store.counts?.counts(for: nav.profile)?.screened ?? store.lists.screening(inbox: nav.profile).count
        }

        /// A list's kept place: on the mail stack, in the profile it shows.
        private func scrollKey(_ place: Place, profile: String?) -> ScrollPlaces.Key {
            ScrollPlaces.Key(place: place, inbox: place.destination == .mail ? profile : nil)
        }

        /// The list on show's kept place, for its scroll view (`keepsTopRow`, `ScrollPlaces.top`).
        private var kept: KeptScroll {
            scrolls.kept(scrollKey(nav.place, profile: nav.profile))
        }

        /// The card's content (`Pages`).
        private var content: some View {
            Pages(
                session: session, nav: nav, feed: feed, feedSeen: feedSeen, expandedGroups: $expandedGroups, kept: kept,
                search: search, searchFocus: searchFocus, read: read, leaveSearch: leaveSearch,
                openAISettings: openAISettings, fixSync: fixSync, accountsSignInStarted: { nav.accountsSignInStarted() }
            )
            // The mail page's task check acts as the bar's buttons do (`TaskLine`).
            .environment(\.actOnOpenMail, OpenMailAction { action, threadIDs in act(action, on: threadIDs) })
        }

        /// The sync notice's button: Settings' Accounts tab, signing a Gmail inbox in again at once.
        private func fixSync(_ action: SyncNotice.Action) {
            withAnimation(Motion.move) { nav.fixSync(action) }
        }
    }
#endif
