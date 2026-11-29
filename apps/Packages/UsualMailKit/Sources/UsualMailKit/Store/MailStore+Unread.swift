import Foundation

/// A thread's unread flag and version as the lists last held it (`MailStore.unreadSeen`).
struct UnreadSeen: Equatable {
    var unread: Bool
    var version: Int
}

extension MailStore {
    /// A number that changes each time this store sees the thread's unread flag change, from any source: the person's
    /// actions here (opening a mail marks it read; Mark as read or unread, a swipe, a seen tick), the server's events
    /// (another device, a rule, the AI), a refresh. 0 for a thread whose flag it has never seen change. The Feed keeps
    /// each new post's stamp when it is shown and marks a post read by scrolling only while its stamp is unchanged
    /// (`FeedShowing`), so a post marked unread anywhere, even while the feed isn't on screen, is never marked read
    /// again by it.
    public func unreadStamp(of threadID: String) -> Int {
        unreadStamps[threadID] ?? 0
    }

    /// Notes the unread flag of every thread the lists hold: one whose flag differs from the one seen last gets a new
    /// stamp. Each change to the copy reloads the lists, so each change is seen, wherever it came from.
    func stampUnreadChanges() {
        var noted = Set<String>()
        let listed =
            lists.home + lists.categories.values.joined() + lists.stacks.values.joined() + lists.waiting
            + lists.screening
        for thread in listed where noted.insert(thread.id).inserted {
            if let seen = unreadSeen[thread.id], seen.unread != thread.unread { stampUnread(thread.id) }
            unreadSeen[thread.id] = UnreadSeen(unread: thread.unread, version: thread.version)
        }
    }

    /// A refresh brings only how threads are now: a thread read and marked unread again on another device while this
    /// one wasn't listening (the iPhone in the background) is unread before and after. Such a thread comes at least two
    /// versions newer (each change raises the version), so an unread thread seen unread before and now two or more
    /// versions newer gets a new stamp too. Other changes can raise a version by two; such a thread is then left alone
    /// by the Feed's scrolling for that showing, which errs the safe way.
    func stampMissedUnreadChanges(in threads: [MailThread]) {
        for thread in threads where thread.unread {
            guard let seen = unreadSeen[thread.id], seen.unread, thread.version >= seen.version + 2 else { continue }
            stampUnread(thread.id)
            unreadSeen[thread.id]?.version = thread.version
        }
    }

    private func stampUnread(_ threadID: String) {
        unreadStampCount += 1
        unreadStamps[threadID] = unreadStampCount
    }
}
