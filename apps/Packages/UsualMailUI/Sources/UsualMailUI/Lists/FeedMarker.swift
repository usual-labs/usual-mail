import SwiftUI

/// The Feed's marker between the posts that are new and those already seen (the owner's words of 2026-11-29: "after
/// we've seen all of them, then we should see like a text or card or divider or something that says, okay, now these
/// are the stuff that you've already seen … So we always know until where we've seen stuff in the feed"): a ticked
/// ring, the seen tick's, then "You're all caught up" in the sections' look and under it, smaller, "Posts you've already
/// seen", centred, then a hairline before the first seen post, as a post ends. At the very top when nothing is new, so
/// that shows at once; not there when nothing has been seen (`FeedSplit.showsMarker`). Posts aren't dimmed: the marker
/// is the cue.
struct FeedMarker: View {
    static let title = "You're all caught up"
    static let subtitle = "Posts you've already seen"
    /// Its id in the feed's stack, which keeps its place by its posts' ids (`scrollPosition`); never a thread's.
    static let id = "feed.marker"

    var body: some View {
        VStack(spacing: 0) {
            VStack(spacing: 6) {
                Icon.seen.view(size: 20, tint: Theme.time)
                    .padding(.bottom, 2)
                Text(verbatim: Self.title)
                    .font(Theme.sans(12, weight: .semibold))
                    .foregroundStyle(Theme.sectionTitle)
                Text(verbatim: Self.subtitle)
                    .font(Theme.sans(10))
                    .foregroundStyle(Theme.time)
            }
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity)
            // As far below the post above as a post's header row is.
            .padding(.top, FeedPostHeader.above)
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.isHeader)
            Rectangle()
                .fill(Theme.cardRule)
                .frame(height: 1)
                .padding(.top, 32)
                .padding(.bottom, 32 - FeedPostHeader.above)
                .accessibilityHidden(true)
        }
    }
}

/// The capsule at the top of the Feed when posts have come since it was shown ("1 new post", "3 new posts"), in the look
/// of what the top of a list says (`topCapsule`): pressing it shows the feed afresh, from its top, the new posts above
/// the marker. It gives way to a pull's capsule in the same place (`shows`). On the Mac a trackpad gesture over it
/// never swipes the post beneath (`trackpadSwipeShield`, the re-check of 2026-12-01).
struct NewPostsCapsule: View {
    let count: Int
    let show: () -> Void

    var body: some View {
        Button(action: show) {
            Text(verbatim: FeedWords.newPosts(count))
                .topCapsule(interactive: true)
                .contentShape(Capsule())
        }
        .buttonStyle(PlainControlStyle())
        .accessibilityLabel(FeedWords.newPosts(count))
        .accessibilityHint("Shows them at the top of the feed.")
        .trackpadSwipeShield()
        .padding(.top, TopWord.inset)
        .transition(.blurReveal)
    }

    /// Whether it shows: posts waiting, and nothing else at the top of the list (`TopWord`: a pull's words, its check,
    /// the server out of reach), the review of `842aac1`.
    static func shows(waiting: Int, under top: TopWord?) -> Bool {
        waiting > 0 && top == nil
    }
}
