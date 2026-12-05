import UsualMailKit

extension SampleData {
    /// The sample a person looks around in before they have a server (the welcome's "Look around with sample mail",
    /// release builds too): core's, with every inbox syncing well, nothing left for the AI and a summary on every mail,
    /// so no warning reads as a fault and no note waits for ever with no server to move it on. Its code pill and code
    /// mail stay, a feature to look at.
    static var visitor: SampleData {
        var data = SampleData.bundled
        for index in data.inboxes.indices {
            data.inboxes[index].status = .ok
            data.inboxes[index].statusDetail = nil
            data.inboxes[index].statusReason = nil
            data.inboxes[index].firstSync = nil
        }
        data.aiStatus.pending = 0
        for index in data.threads.indices where (data.threads[index].summary ?? "").isEmpty {
            data.threads[index].summary = summaries[data.threads[index].id]
        }
        return data
    }

    /// What the AI would have said of the sample's mail that has no summary yet.
    private static let summaries: [String: String] = [
        "thr_14": "Can't make Thursday; asks to move the call to Friday at the same time.",
        "thr_15": "Your Quillpad sign-in code, valid for ten minutes.",
        "thr_16": "Sent the three design directions; asks which one to take forward.",
        "thr_11": "Two items are on their way and arrive on Wednesday.",
        "thr_12": "Dinner at theirs on Saturday at seven; bring wine if you like.",
        "thr_26": "The sale is over, but here is 15% off anyway.",
        "thr_27": "Asks for fifteen minutes this week to talk about your sales pipeline.",
        "thr_28": "Follows up on an offer to write a guest post for your blog.",
    ]
}

#if DEBUG
    /// The sample as the onboarding tour's clips show it (`-UsualMailTour YES`, made by `apps/scripts/make-tour.sh`):
    /// the visitor's sample (every inbox syncing well, nothing left for the AI, a summary on every mail) with no code
    /// pill or code mail, so no warning, note, pill or opening words take the eye from the feature a clip shows. Debug
    /// builds only; the sample itself stays as core has it.
    extension SampleData {
        /// The sample with a sign-in link on Quillpad's code mail (`thr_15`), a minute after its code, so the link pill
        /// shows (`-UsualMailLink YES`): where the mail's "Sign in to Quillpad" button goes. Core's sample has none; a
        /// server finds one only in mail whose sender's domain the provider proved.
        var signInLink: SampleData {
            var data = self
            let code = data.recentCode
            data.recentLink = RecentLink(
                host: "quillpad.example", kind: .signIn,
                // Its code let Quillpad's mail skip Screening, but Quillpad isn't let in.
                letIn: false,
                // As a server sends it: "Quillpad" only repeats quillpad.example, so the host alone says who it is from.
                name: "",
                domain: "quillpad.example", threadId: code?.threadId ?? "thr_15",
                inboxId: code?.inboxId ?? "inb_northwind",
                receivedAt: (code?.receivedAt ?? data.now.addingTimeInterval(-120)).addingTimeInterval(60))
            return data
        }

        /// The sample with the Feed's first post (`thr_8`) wider than the card, as a newsletter of a fixed width is
        /// (`-UsualMailWide YES`): a trackpad swipe over it scrolls the mail sideways, never swiping the post.
        var widePost: SampleData {
            var data = self
            for index in data.messages.indices where data.messages[index].threadId == "thr_8" {
                let wide =
                    #"<div style="width:1400px;padding:8px 0">A table as wide as a newsletter's, 1,400 pixels.</div>"#
                data.messages[index].html = (data.messages[index].html ?? "") + wide
            }
            return data
        }

        /// The sample with Sam's "Brand refresh: next steps" (`thr_16`) sent to two people and copied to five
        /// (`-UsualMailRecipients YES`), so the mail page's details show To, Cc, "you" and "and 2 more". Core's sample
        /// sends every mail to its inbox alone.
        var manyRecipients: SampleData {
            var data = self
            for index in data.messages.indices where data.messages[index].threadId == "thr_16" {
                data.messages[index].to = [
                    Address(name: "Northwind Studio", email: "hello@northwind.example"),
                    Address(name: "Marek Olsen", email: "marek@northwind.example"),
                ]
                data.messages[index].cc = [
                    Address(name: "Dana Whitfield", email: "dana@lumen.example"),
                    Address(name: "Ines Carvalho", email: "ines@lumen.example"),
                    Address(name: "Priya Natarajan", email: "priya@lumen.example"),
                    Address(name: "Leo Brandt", email: "leo@lumen.example"),
                    Address(email: "archive@northwind.example"),
                ]
            }
            return data
        }

        /// The sample with the threads `ids` read, and their messages (`-UsualMailRead`).
        func reading(_ ids: Set<String>) -> SampleData {
            guard !ids.isEmpty else { return self }
            var data = self
            for index in data.threads.indices where ids.contains(data.threads[index].id) {
                data.threads[index].unread = false
            }
            for index in data.messages.indices where ids.contains(data.messages[index].threadId) {
                data.messages[index].unread = false
            }
            return data
        }

        static var tour: SampleData {
            var data = SampleData.visitor
            data.recentCode = nil
            // Nor its code mail, which Notifications lists since 2026-12-01: the tour's clips and screenshots show the tab
            // without it (the review of 2026-12-01). The full sample keeps it.
            for index in data.threads.indices where data.threads[index].category == .otp {
                data.threads[index].done = true
            }
            return data
        }
    }
#endif
