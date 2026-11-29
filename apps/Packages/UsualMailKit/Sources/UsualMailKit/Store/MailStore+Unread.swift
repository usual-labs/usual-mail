import Foundation

/// A thread's unread flag and version as the lists last held it (`MailStore.unreadSeen`).
struct UnreadSeen: Equatable {
    var unread: Bool
    var version: Int
}

extension MailStore {
    /// A number that changes when this store sees a thread's read state change, or can't be sure it didn't: the Feed
    /// keeps each new post's stamp when it is shown and marks a post read by scrolling only while its stamp is unchanged
    /// (`FeedShowing`). 0 for a thread whose stamp has never changed. It changes, at a reload of the lists (each change
    /// to the copy reloads them: the person's actions here, the server's events, a refresh):
    /// - when a listed thread's unread flag differs from the one seen at the last reload that listed it;
    /// - when a thread the lists didn't hold at the last reload is listed again (done, trashed, its sender blocked,
    ///   and back), whatever its flag or version: what happened while it was in no list isn't seen;
    /// - when an unread thread last seen unread comes two or more versions newer: each change raises the version, so a
    ///   read and an unread made where this store couldn't see them (another device while this one wasn't listening)
    ///   come at least two versions on. Other changes can raise it by two (the contract allows a rise of more than one);
    ///   the Feed then leaves that post alone until it is shown afresh, the safe side (known-issues.md).
    public func unreadStamp(of threadID: String) -> Int {
        unreadStamps[threadID] ?? 0
    }

    /// Compares the threads the lists now hold with those seen at the last reload (`unreadStamp(of:)`).
    func stampUnreadChanges() {
        var listed = Set<String>()
        let threads =
            lists.home + lists.categories.values.joined() + lists.stacks.values.joined() + lists.waiting
            + lists.screening
        for thread in threads where listed.insert(thread.id).inserted {
            let seen = unreadSeen[thread.id]
            let back = listedAtLastReload.map { !$0.contains(thread.id) } ?? false
            let flipped = seen.map { $0.unread != thread.unread } ?? false
            let missed = seen.map { $0.unread && thread.unread && thread.version >= $0.version + 2 } ?? false
            if back || flipped || missed { stampUnread(thread.id) }
            unreadSeen[thread.id] = UnreadSeen(unread: thread.unread, version: thread.version)
        }
        listedAtLastReload = listed
    }

    private func stampUnread(_ threadID: String) {
        unreadStampCount += 1
        unreadStamps[threadID] = unreadStampCount
    }
}
