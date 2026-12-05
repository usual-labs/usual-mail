import SwiftUI
import UsualMailKit

/// The Feed tab (owner's request of 2026-11-18: "each mail content to be shown as a post in the feed like instagram
/// and be scrollable"): every newsletter in the chosen profile, one post after another, each showing the mail itself,
/// so the feed is read without opening anything. A post's messages are fetched only as it comes near the screen
/// (`FeedPosts`). Clicking its header or subject opens the mail page. Each post's header (who and when) sticks to the
/// top while its post scrolls under it, until the next post's header pushes it away (the owner's words of 2026-11-25:
/// "each items header should stick to the top and then scroll when next items comes"; on the Mac too since 2026-12-05:
/// "In the desktop app, in the feeds, the header won't stick when we scroll … Also put it there").
///
/// What is new and what has been seen (the owner's words of 2026-11-29; `FeedSeen`): the unread posts first, newest
/// first, then the marker ("You're all caught up", `FeedMarker`), then the read posts, newest first. A post the person
/// scrolls through counts as seen and, if it was new, is marked read, silently (`FeedSeenWatch`). Nothing moves while
/// the feed is on screen: the split is the one taken when the feed was shown, until it is shown afresh, which scrolls
/// it to its top. Posts that come meanwhile wait, and a capsule at the top says how many ("2 new posts"); pressing it
/// shows them.
struct FeedView: View {
    /// The inbox the profile switch picked, or nil for every inbox.
    let inboxId: String?
    /// Kept by the window, so coming back from the mail page fetches nothing again.
    let posts: FeedPosts
    /// What is new and what has been seen, kept by the window.
    let seen: FeedSeen
    /// A mail is open over the feed (on the iPhone the feed stays under it).
    var covered = false
    let open: (String) -> Void
    @Environment(MailStore.self) private var store
    /// Where the feed was, kept by the window (`ScrollPlaces`).
    @Environment(\.keptScroll) private var kept
    /// What the top of the list says (a pull, its check, the server out of reach): the new posts give way to it.
    @Environment(\.topWord) private var topWord
    @Environment(\.scenePhase) private var scenePhase
    #if os(macOS)
        /// The window is the key window of the app in front.
        @Environment(\.appearsActive) private var appearsActive
    #endif

    /// The feed's top, for going back to it when the feed is shown afresh.
    static let topID = "feed.top"

    var body: some View {
        // At the store's now: a snoozed newsletter comes back when the store re-reads the copy at its time.
        let list = CategoryList(store.lists, tab: .reads, inbox: inboxId, now: store.now)
        let split = seen.split(list.threads)
        let shown = split.posts
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0, pinnedViews: Self.pinned) {
                    if split.showsMarker && split.new.isEmpty { marker }
                    ForEach(Array(shown.enumerated()), id: \.element.id) { index, thread in
                        FeedSection(
                            thread: thread, inbox: store.lists.inbox(id: thread.inboxId), posts: posts, seen: seen,
                            // The first screenful comes into focus one after another; a post scrolled to, at once.
                            delay: index < 4 ? Motion.delay(at: index) : 0, last: index == shown.count - 1
                        ) { open(thread.id) }
                        if split.showsMarker && index == split.new.count - 1 { marker }
                    }
                    if list.threads.isEmpty && store.hasLoadedFromDisk {
                        Text(verbatim: CategoryList.emptyWords(for: .reads))
                            .font(Theme.sans(12))
                            .foregroundStyle(Theme.sectionTitle)
                            .frame(maxWidth: .infinity)
                            .padding(.top, 8)
                            .revealOnAppear()
                    }
                    if let note = AIWords.note(status: store.aiStatus, threads: list.threads) {
                        Text(verbatim: note)
                            .font(Theme.sans(10))
                            .foregroundStyle(Theme.time)
                            .multilineTextAlignment(.center)
                            .frame(maxWidth: .infinity)
                            .padding(.top, 40)
                            .revealOnAppear(delay: Motion.longestWait)
                    }
                }
                .scrollTargetLayout()
                .padding(Theme.page)
                // The whole stack with its margin, so going to it reaches the very top.
                .id(Self.topID)
                .animation(Motion.move, value: shown.map(\.id))
            }
            .scrollIndicators(.never)
            // Back at the post that was at the top, coming back to the mail stack or from a mail: a post's height is
            // known only once its mail is laid out, so the post, not the distance. Not after the feed was shown afresh
            // while it wasn't here: then it starts at its top.
            .scrollPosition(id: keptPlace, anchor: .top)
            // The part on screen, between the bars over the feed, for the posts' places (`FeedSeen`).
            .onScrollGeometryChange(for: ClosedRange<Double>.self) { geometry in
                let top = Double(geometry.contentInsets.top)
                return top...max(top, Double(geometry.containerSize.height - geometry.contentInsets.bottom))
            } action: { _, visible in
                seen.visible(visible)
            }
            // Only the person's own scroll marks posts (a finger, a trackpad or a wheel, and the glide after it).
            .onScrollPhaseChange { _, phase in
                seen.scrolling(Self.isPersonsScroll(phase))
            }
            // Shown afresh: from the top, so no new post is left above the screen; one shown afresh while the feed
            // wasn't here (a mail or search open over it) applied as it comes back.
            .onChange(of: seen.toTop) { goToTop(proxy, animated: true) }
            .onAppear {
                if seen.toTop != seen.appliedTop { goToTop(proxy, animated: false) }
            }
            .overlay(alignment: .top) {
                if NewPostsCapsule.shows(waiting: split.waiting, under: topWord) {
                    NewPostsCapsule(count: split.waiting) { seen.newShowing() }
                }
            }
            .animation(Motion.move, value: split.waiting)
        }
        .onAppear {
            if seen.mark == nil { seen.mark = { [store] ids in await store.markRead(opening: ids) } }
            if seen.stamp == nil { seen.stamp = { [store] id in store.unreadStamp(of: id) } }
            seen.forgetPlace = { [kept] in
                if let kept { kept.places.forget(kept.key) }
            }
            seen.show(list.threads)
            seen.appeared(true)
        }
        .onDisappear { seen.appeared(false) }
        // Shown afresh (`FeedSeen.newShowing`), or the list changed: a showing is taken when there is none to keep.
        .onChange(of: seen.showing == nil) { seen.show(list.threads) }
        .onChange(of: list.threads) { _, threads in seen.show(threads) }
        .onChange(of: looking, initial: true) { _, looking in seen.inFront(looking) }
        // Marks wait while the copy may be behind the server (`MailStore.mayBeBehind`).
        .onChange(of: store.mayBeBehind, initial: true) { _, behind in seen.hold(behind) }
    }

    /// The kept place the scroll view starts at and records, unless the feed was shown afresh while it wasn't on screen
    /// (`FeedSeen.appliedTop` behind `toTop`): then none, so it starts at its top.
    private var keptPlace: Binding<String?> {
        guard seen.toTop == seen.appliedTop, let kept else { return .constant(nil) }
        return kept.places.top(kept.key)
    }

    /// To the feed's very top, its kept place forgotten, noting the showing gone to.
    private func goToTop(_ proxy: ScrollViewProxy, animated: Bool) {
        if let kept { kept.places.forget(kept.key) }
        if seen.appliedTop != seen.toTop { seen.appliedTop = seen.toTop }
        Task { @MainActor in
            withAnimation(animated ? Motion.move : nil) { proxy.scrollTo(Self.topID, anchor: .top) }
        }
    }

    /// The marker between the new posts and the seen ones.
    private var marker: some View {
        FeedMarker()
            .id(FeedMarker.id)
            .revealOnAppear()
            .transition(.opacity)
    }

    private var looking: Bool {
        #if os(macOS)
            Self.looking(scenePhase: scenePhase, appearsActive: appearsActive, covered: covered)
        #else
            Self.looking(scenePhase: scenePhase, appearsActive: nil, covered: covered)
        #endif
    }

    /// Whether the person can be looking at the feed: the app in front (on the Mac, `appearsActive`: the window the
    /// key one of the app in front; on the iPhone, nil, the scene active) and no mail open over it (`covered`).
    static func looking(scenePhase: ScenePhase, appearsActive: Bool?, covered: Bool) -> Bool {
        let front = appearsActive.map { $0 && scenePhase != .background } ?? (scenePhase == .active)
        return front && !covered
    }

    /// Whether a scroll phase is the person's own scroll: their finger, trackpad or wheel moving the feed
    /// (`interacting`, which a Mac's wheel reports too), or the glide after it (`decelerating`); not a scroll the app
    /// makes (`animating`), nor a finger merely down (`tracking`).
    static func isPersonsScroll(_ phase: ScrollPhase) -> Bool {
        phase == .interacting || phase == .decelerating
    }

    /// The posts' headers stick, on the iPhone and the Mac.
    static let pinned: PinnedScrollableViews = [.sectionHeaders]
}

/// One post: its header as the section's (stuck to the top while its post scrolls under it) over the post. The two move
/// as one under a finger moving sideways on the iPhone, or two on the Mac's trackpad, and do what Settings says (`SwipeList.feed`: by default left blocks the sender,
/// asking first, and right archives the post; the owner's words of 2026-11-27), sharing one `SwipeModel`. While it is
/// built it tells `FeedSeen` where its mail is as it scrolls, and whether its mail is ready to count.
private struct FeedSection: View {
    let thread: MailThread
    let inbox: Inbox?
    let posts: FeedPosts
    let seen: FeedSeen
    let delay: Double
    let last: Bool
    let open: () -> Void
    @Environment(MailStore.self) private var store
    @State private var swipe = SwipeModel()
    /// The message whose HTML stands at its page's height (`HTMLMailView.laidOut`).
    @State private var laidOut: String?
    /// Where its mail last was and whether it is built, not observed: it changes with every point scrolled.
    @State private var frame = LastFrame()

    var body: some View {
        let state = posts.state(of: thread)
        let ready = FeedPostReadiness(state: state, current: posts.isCurrent(thread), laidOut: laidOut)
        Section {
            FeedPost(
                thread: thread, inbox: inbox, state: state, last: last, swipe: swipe, open: open, laidOut: $laidOut,
                moved: { rect in
                    frame.rect = rect
                    report(ready)
                }
            )
            // Only looks: never `store.open`, which marks the mail read and is the one mail open.
            .task(id: FeedPosts.Version(thread)) {
                await posts.load(thread) { await store.detail(threadID: $0) }
            }
            .revealOnAppear(delay: delay)
            .transition(.blurReveal)
            .onChange(of: ready.isReady) { report(ready) }
            // Placed at once: a post built again with its mail kept doesn't move until scrolled, and its first frame
            // came before it was marked built.
            .onAppear {
                frame.built = true
                report(ready)
            }
            .onDisappear {
                frame.built = false
                seen.place(thread.id, nil)
            }
        } header: {
            FeedPostHeader(thread: thread, inbox: inbox, open: open)
                // Stuck at the top it covers the post under it: the feed counts a post's lines as shown below it.
                .onGeometryChange(for: Double.self) {
                    Double($0.size.height)
                } action: {
                    seen.header(height: $0)
                }
                .swipes(.feed, [thread], model: swipe, part: .top)
                // The post the feed keeps its place by (`scrollPosition`).
                .id(thread.id)
                .revealOnAppear(delay: delay)
                .transition(.blurReveal)
        }
    }

    /// Tells the feed where its mail is now, while it is built: a frame arriving after it left isn't taken.
    private func report(_ ready: FeedPostReadiness) {
        guard frame.built, let rect = frame.rect else { return }
        seen.place(
            thread.id,
            FeedSeen.Frame(top: Double(rect.minY), end: Double(rect.maxY), ready: ready.isReady))
    }

    /// A post's last frame and whether it is built, kept without redrawing it.
    final class LastFrame {
        var rect: CGRect?
        var built = false
    }
}

/// A post's header, like an Instagram post's: the sender's avatar and name, and how long ago, one button that opens the
/// mail, with the row's right-click menu, dragged onto the rail as a row is. While it sticks to the top it stands on the
/// card's own ground, reaching the card's edges, so the post scrolling under it doesn't show through; in its place in
/// the feed it has none, as that ground would show as a band.
struct FeedPostHeader: View {
    let thread: MailThread
    let inbox: Inbox?
    let open: () -> Void
    @Environment(MailStore.self) private var store
    /// Whether it is stuck to the top of the feed.
    @State private var stuck = false
    /// Whether it stands at the top of the feed, as a stuck header does (its post scrolling under it); one pushed away
    /// by the next is stuck but above it.
    @State private var atTop = false

    /// The room above and below its row, for the ground it sticks on (on the Mac 0 and 8 until it stuck there too).
    static let above: CGFloat = 10
    static let below: CGFloat = 10

    var body: some View {
        let sender = HomeWords.shownSender(of: thread, inbox: inbox)
        let name = FeedWords.sender(of: thread, inbox: inbox)
        Button(action: open) {
            HStack(spacing: 6) {
                Avatar(name: name, key: sender.key, avatar: sender.avatar)
                Text(verbatim: name)
                    .font(Theme.sans(12))
                    .foregroundStyle(Theme.ink)
                    .lineLimit(1)
                Spacer(minLength: 12)
                TimelineView(.everyMinute) { context in
                    Text(HomeWords.ago(thread.lastMessageAt, now: context.date))
                        .font(Theme.sans(10))
                        .foregroundStyle(Theme.time)
                }
            }
            .contentShape(Rectangle())
            .rowHover()
        }
        .buttonStyle(PlainControlStyle())
        .rowMenu(for: thread, open: open) { action in
            Task { await store.perform(action, on: [thread.id]) }
        }
        .mailDraggable([thread.id], name: name, subject: thread.subject)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
        .accessibilityHint("Opens the mail")
        // Outside the hover's box, which hugs the row: room above and below for the ground it sticks on.
        .padding(.top, Self.above)
        .padding(.bottom, Self.below)
        .background { stuckGround }
        // Stuck once its top reaches the top of the feed's scroll view.
        .onGeometryChange(for: Double.self) {
            Double($0.frame(in: .scrollView).minY)
        } action: { top in
            stuck = top <= 0.5
            atTop = abs(top) <= 0.5
        }
        // Where the header at the top of the feed is, for the layout tests (`LayoutMarks`); nothing in the app reads it.
        .overlay {
            if atTop { Color.clear.layoutMark(.stuckHeader) }
        }
        .animation(.easeOut(duration: 0.15), value: stuck)
    }

    /// The card's ground behind it while it is stuck, reaching the card's edges, with a hairline under it.
    private var stuckGround: some View {
        Rectangle()
            .fill(Theme.card)
            .background(.ultraThinMaterial)
            .overlay(alignment: .bottom) { Rectangle().fill(Theme.cardRule).frame(height: 1) }
            .padding(.horizontal, -Theme.pageInset)
            .opacity(stuck ? 1 : 0)
    }
}

/// One newsletter as a post, under its header (`FeedPostHeader`): the subject, the summary as a caption, then the mail
/// as its sender wrote it, in full, and a hairline before the next post. The subject opens the mail page, carries the
/// row's right-click menu, and drags onto the rail as a row does.
struct FeedPost: View {
    let thread: MailThread
    let inbox: Inbox?
    let state: FeedPosts.State
    /// The feed's last post: no hairline after it.
    let last: Bool
    /// Where a swipe has moved the post, shared with its header (`SwipePart`).
    var swipe: SwipeModel? = nil
    let open: () -> Void
    /// Set to its message's id once its HTML stands at its page's height (`HTMLMailView.laidOut`).
    var laidOut: Binding<String?>? = nil
    /// Told where the post's mail is in the feed's scroll view as it moves, from its subject to where its mail ends.
    var moved: ((CGRect) -> Void)? = nil
    @Environment(MailStore.self) private var store

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            VStack(alignment: .leading, spacing: 12) {
                subject
                if let caption = FeedWords.caption(for: thread) {
                    // A model's plain text: shown as text, never as markup.
                    Text(verbatim: caption)
                        .font(Theme.sans(12))
                        .foregroundStyle(Theme.secondary)
                        .lineLimit(2)
                        .truncationMode(.tail)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                content
            }
            .onGeometryChange(for: CGRect.self) {
                $0.frame(in: .scrollView)
            } action: {
                moved?($0)
            }
            // The post moves with its header; the hairline after it stays.
            .swipes(.feed, [thread], model: swipe, part: .bottom)
            if !last {
                Rectangle()
                    .fill(Theme.cardRule)
                    .frame(height: 1)
                    .padding(.top, 32)
                    // 32 to the next post's header row, its own room above counted.
                    .padding(.bottom, 32 - FeedPostHeader.above)
                    .accessibilityHidden(true)
            }
        }
    }

    /// The subject, a button that opens the mail.
    private var subject: some View {
        Button(action: open) {
            Text(verbatim: thread.subject.isEmpty ? "(no subject)" : thread.subject)
                .font(Theme.sans(13, weight: .medium))
                .foregroundStyle(Theme.ink)
                .multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
                .rowHover()
        }
        .buttonStyle(PlainControlStyle())
        .rowMenu(for: thread, open: open) { action in
            Task { await store.perform(action, on: [thread.id]) }
        }
        .mailDraggable([thread.id], name: FeedWords.sender(of: thread, inbox: inbox), subject: thread.subject)
        .accessibilityHint("Opens the mail")
    }

    /// The mail itself, a small spinner until it arrives, or its opening words when it can't be had.
    @ViewBuilder private var content: some View {
        switch state {
        case .shown(let detail):
            if let message = FeedWords.shown(in: detail) {
                MessageBody(message: message, client: store.apiClient, laidOut: laidOut)
                    .revealOnAppear()
            }
        case .loading:
            // As tall as a web view before it has measured its page, so the post doesn't jump twice.
            ProgressView()
                .controlSize(.small)
                .frame(maxWidth: .infinity, minHeight: 120)
        case .unavailable:
            let words = HomeWords.oneLine(thread.snippet)
            if !words.isEmpty {
                Text(verbatim: words)
                    .font(Theme.sans(12))
                    .foregroundStyle(Theme.body)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }
}
