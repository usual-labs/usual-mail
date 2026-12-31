#if os(iOS)
    import SwiftUI
    import UIKit
    import UsualMailKit

    /// The paired iPhone, as the owner's concept of 2026-11-20 lays it out: over the wallpaper, a top row (search, the
    /// switcher, settings: the Mac's rail, `PhoneTopBar`), then the card as wide as the screen and running to its foot,
    /// and at the card's foot the Mac's row of tabs and mail buttons (`WindowBar`, compact), its tabs in two sets that a
    /// swipe on them turns (`TabSet`). Everything else is the
    /// Mac's: the same stacks (`Navigation`), the same pages in the card (`Pages`), the same store. While the first run
    /// isn't done it shows the first run's steps instead, as the Mac's window does (`MailStage`).
    struct PhoneWindow: View {
        let session: AppSession
        @Environment(MailStore.self) private var store
        @Environment(\.speechListener) private var listener
        @Environment(\.scenePhase) private var scenePhase
        /// The stack showing, what each holds (the mail stack's profile among it), and search over it.
        @State private var nav = LaunchOptions.current.navigation
        /// The Tasks row index, built once per change of the copy or the day (`TaskRowIndexing`).
        @State private var taskRowCache = TaskRowIndex.Cache()
        /// The Feed's posts' messages, kept while the window is open.
        @State private var feed = FeedPosts()
        /// What the Feed shows as new and as seen, kept while the window is open, so it comes back from a mail as it was.
        @State private var feedSeen = FeedSeen()
        /// The notification groups shown expanded, kept while the window is open.
        @State private var expandedGroups = ExpandedGroups()
        /// Where each stack's list was scrolled to, so coming back to it or from a mail finds it there.
        @State private var scrolls = ScrollPlaces()
        /// The rows picked in the list on show, to do one thing to all of them.
        @State private var picks = ListPicks()
        /// The search page's query and answers, kept while the window is open.
        @State private var search = LaunchOptions.current.searchModel()
        /// Rises with each press of search, to give its field the focus again.
        @State private var searchFocus = 0
        /// How the app goes to the background and comes back, for the store and the Feed (`Comeback`).
        @State private var comeback = Comeback()
        /// What each tab holds that hasn't been seen on this iPhone, for the dots on the tabs.
        @State private var news = TabNews()
        /// The mail being written, in a sheet over the window (`ComposeHost`).
        @State private var composing: ComposeTarget?
        /// The mails being answered one by one, in a sheet too.
        @State private var answering: ReplySession?
        /// The reply being said aloud, whose card stands in the place of the row at the card's foot.
        @State private var spoken = SpokenReplies()
        /// Which set of tabs the row at the card's foot shows (`TabSet`): the one holding the page the app opens on.
        @State private var tabSets = TabSets(opening: LaunchOptions.current.navigation)

        var body: some View {
            let stage = MailStage.showing(store, onboarding: Onboarding.isNeeded(store))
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
            // A reply is said first (`SpokenReplies`).
            .environment(
                \.compose,
                store.canWrite ? ComposeAction { spoken.ask($0, in: store, by: listener) { composing = $0 } } : nil
            )
            .environment(
                \.answerAll,
                store.canWrite ? AnswerAllAction { answering = ReplySession($0, store: store) } : nil
            )
            .modifier(ComposeSheet(target: $composing))
            .modifier(AnswersSheet(session: $answering, reopen: { composing = $0 }))
            .onAppear {
                ComposeDesk.shared.take(store)
                AlertDesk.shared.take(store)
            }
            .task { await store.start() }
            .environment(spoken)
            .task(id: store.draftsAnswers) { await spoken.getReady(for: store, by: listener) }
            .task(id: store.hasLoadedFromDisk) {
                guard store.hasLoadedFromDisk, store.canWrite else { return }
                if let target = LaunchOptions.current.compose { composing = target }
                if LaunchOptions.current.answersAll {
                    answering = ReplySession(ToReplyList(store.lists, inbox: nil).mine(in: store), store: store)
                }
            }
            // iOS stops the app's connection while it is in the background: back from it, the lists are asked for
            // afresh, the Feed holding its marks until they have come (`Comeback`).
            .onChange(of: scenePhase) { _, phase in
                comeback.phone(phase, at: Date(), store: store, feed: feedSeen)
                if phase == .background { saveOpenMail() }
            }
        }

        /// The app is leaving the front: what is being written goes to the server now, and a mail being sent goes out,
        /// with the time iOS gives.
        private func saveOpenMail() {
            guard store.unsavedMail != nil else { return }
            let time = BackgroundTime()
            Task {
                await store.saveOpenMail()
                time.end()
            }
        }

        /// The top row, the card and the row at its foot.
        private var mail: some View {
            GeometryReader { geometry in
                // The wallpaper fills the screen, under the status bar and the home indicator too.
                let insets = geometry.safeAreaInsets
                let screen = CGSize(
                    width: geometry.size.width + insets.leading + insets.trailing,
                    height: geometry.size.height + insets.top + insets.bottom)
                VStack(spacing: PhoneLayout.gap) {
                    PhoneTopBar(
                        nav: nav, inboxes: store.lists.inboxes, counts: store.counts,
                        drafts: store.lists.drafts(inbox: nil).count,
                        chooseProfile: { id in withAnimation(Motion.move) { nav.choose(profile: id) } },
                        press: { target in
                            withAnimation(Motion.move) { nav.press(target) }
                            if target == .search { searchFocus += 1 }
                        }, code: store.recentPill, codeEnds: store.recentCodeEnd, openCode: openCode
                    )
                    .padding(.horizontal, PhoneLayout.topMargin)
                    PhoneCard {
                        Pages(
                            session: session, nav: nav, feed: feed, feedSeen: feedSeen, expandedGroups: $expandedGroups,
                            kept: kept,
                            search: search, searchFocus: searchFocus, read: read, leaveSearch: leaveSearch,
                            openAISettings: openAISettings, fixSync: fixSync,
                            accountsSignInStarted: { nav.accountsSignInStarted() }, swipeBack: { nav.back() }
                        )
                        // The mail page's task check acts as the bar's buttons do (`TaskLine`).
                        .environment(
                            \.actOnOpenMail, OpenMailAction { action, threadIDs in act(action, on: threadIDs) }
                        )
                    }
                }
                // At the card's foot, over it: the lists scroll under the row and end above it.
                .safeAreaInset(edge: .bottom, spacing: 0) {
                    VStack(spacing: 8) {
                        SendStrip()
                        UndoStrip()
                        SampleMarker()
                        ZStack(alignment: .bottom) {
                            let speaks = spoken.reply != nil
                            WindowBar(
                                nav: $nav, screeningCount: screeningCount, namesSettingsTabs: false, compact: true,
                                dots: news.dots(
                                    in: store.lists, inbox: nav.profile, now: store.now,
                                    except: nav.showsTabs ? nav.mailPlace.tab : nil, tasks: store.hasTasks),
                                tabSet: tabSets.shown(on: nav), turn: { tabSets.turn(on: nav) },
                                back: back, act: { action, threadID in act(action, on: threadID) }
                            )
                            .reveal(!speaks)
                            .disabled(speaks)
                            .accessibilityHidden(speaks)
                            SpokenReplyCard(spoken: spoken)
                        }
                    }
                    .animation(Motion.move, value: spoken.reply == nil)
                    .padding(.horizontal, PhoneLayout.barMargin)
                }
                // Settings' preview of the background blurs against the screen, and the top row's ink takes the tone of
                // the wallpaper under it.
                .environment(\.windowSize, screen)
                .environment(\.railWindow, screen)
            }
            .modifier(AlertsInWindow(nav: $nav))
            .modifier(PicksInWindow(picks: picks, nav: nav))
            .modifier(SendersInWindow(nav: $nav))
            .modifier(RulesInWindow(nav: $nav))
            .modifier(PapersInWindow())
            // Another tab or profile in the mail stack starts its list at the top; the other lists stay where they
            // were left (`ScrollPlaces`).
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
            .onChange(of: nav.reading) { _, id in
                if id == nil { Task { await store.open(threadID: nil) } }
            }
            // The row shows the set holding a page reached any way but a swipe, and keeps it through a mail and search.
            .onChange(of: nav) { _, nav in tabSets.follow(nav) }
            // The tab looked at counts what it lists as seen, as the lists change (`TabNews`).
            .onChange(of: newsLook, initial: true) { _, look in
                guard look.loaded else { return }
                news.update(
                    lists: look.lists, inbox: look.inbox, now: store.now, looking: look.looking, keeps: !store.isSample,
                    tasks: look.tasks)
            }
        }

        /// What the dots on the tabs follow: the lists, the profile, and the tab being looked at: the mail stack's
        /// tab, its list or a mail from it showing (not search over it), while the app is in front.
        private var newsLook: TabNews.Look {
            let looking = nav.showsTabs && scenePhase == .active ? nav.mailPlace.tab : nil
            return TabNews.Look(
                lists: store.lists, inbox: nav.profile, looking: looking, loaded: store.hasLoadedFromDisk,
                tasks: store.hasTasks)
        }

        /// Reads a thread in the card.
        private func read(_ threadID: String) {
            withAnimation(Motion.move) { nav.open(threadID) }
        }

        /// The code pill's "Open the mail" (`Navigation.openCode`).
        private func openCode(_ threadID: String) {
            withAnimation(Motion.move) { nav.openCode(threadID) }
        }

        /// Search's way out once its field is clear: the stack as it was.
        private func leaveSearch() {
            withAnimation(Motion.move) { nav.leaveSearch() }
        }

        /// Search's offer when asking needs the AI set up: the Settings stack on its AI tab.
        private func openAISettings() {
            withAnimation(Motion.move) { nav.openSettings(.ai) }
        }

        /// The sync notice's button: Settings' Accounts tab, signing a Gmail inbox in again at once.
        private func fixSync(_ action: SyncNotice.Action) {
            withAnimation(Motion.move) { nav.fixSync(action) }
        }

        /// The mail page's back: back to the list; search's capsule: the stack as it was.
        private func back() {
            withAnimation(Motion.move) { nav.back() }
        }

        /// Does what the person chose to the open mail. The card goes back to the list it was opened from, where the
        /// undo strip says what happened.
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

        /// The server's count when the iPhone has one, else what the copy holds, in the mail stack's profile.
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
    }

    /// The concept's measures, read off its frame (414 points wide): the top row's controls 16 from the screen's edges
    /// and 16 above the card (24 in the concept, made "a bit less" at the owner's word of 2026-11-24); the row at the
    /// card's foot 16 from the edges too, since its controls grew to 44 points (2026-11-25; it was 20, so the tabs
    /// fitted a 393-point screen with the longest name showing; now a chosen tab is named when it fits, `BarFit`).
    enum PhoneLayout {
        static let gap: CGFloat = 16
        static let topMargin: CGFloat = 16
        static let barMargin: CGFloat = 16
    }

    /// The frosted card on the iPhone: as wide as the screen, rounded at the top, its ground running under the row at
    /// its foot, the home indicator and the keyboard to the screen's edge. The content keeps to the safe area, so a
    /// list ends above that row; what scrolls on under the row fades out within its height, so mail doesn't show
    /// through the row's glass (seen in the simulator on real mail, 2026-11-20; the system's own scroll edge effect
    /// didn't reach lists this deep under a `safeAreaBar`).
    struct PhoneCard<Content: View>: View {
        @ViewBuilder var content: Content

        /// How far under the content's foot it fades to nothing: the row's height.
        static var fade: CGFloat { 44 }

        /// The radius of its top corners: the system's inset cards' and buttons' inside it (Settings' sections), so
        /// the pane and what it holds round alike (the owner's words of 2026-11-25: "increase the content pane border
        /// radius, so it matches the other buttons and cards within the page"; it was 16).
        static var radius: CGFloat { 26 }

        var body: some View {
            let shape = UnevenRoundedRectangle(topLeadingRadius: Self.radius, topTrailingRadius: Self.radius)
            content
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                .mask {
                    Color.black.overlay(alignment: .bottom) {
                        LinearGradient(
                            stops: [.init(color: .black, location: 0), .init(color: .clear, location: 0.75)],
                            startPoint: .top, endPoint: .bottom
                        )
                        .frame(height: Self.fade)
                        .offset(y: Self.fade)
                    }
                }
                .background {
                    shape.fill(Theme.card)
                        .background(.ultraThinMaterial, in: shape)
                        .ignoresSafeArea(edges: .bottom)
                }
                .mask { shape.ignoresSafeArea(edges: .bottom) }
        }
    }
#endif
