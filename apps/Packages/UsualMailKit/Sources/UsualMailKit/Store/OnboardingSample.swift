import Foundation

extension Onboarding {
    /// The words of the sample a person can look around in before they have a server (the welcome's "Look around with
    /// sample mail"; `MailStore.sample` with no server behind it). For the owner's review; none approved yet.
    public enum Sample {
        /// The welcome's choice, and the quiet link on "Connect to your server".
        public static let lookAround = "Look around with sample mail"
        /// The marker at the card's foot while the sample shows.
        public static let marker = "Sample mail"
        /// The marker's button, back to the pairing screens.
        public static let connect = "Connect your server"
        /// What the sample says where a server would answer (`APIError.sample`): a setting saved, a sender unblocked,
        /// older mail searched.
        public static let noServer = "This is sample mail, so there's no server to ask."
        /// Pulling a list down to check for mail.
        public static let noNewMail = "This is sample mail, so no new mail comes in."
        /// Adding a Gmail account, or signing one in with Google again.
        public static let gmail =
            "Gmail connects through your own server, and sample mail has none. Connect your server first."
        /// The undo strip after unsubscribing from a Feed post: the block is real in the sample, the request isn't.
        public static let unsubscribed = "Blocked. This is sample mail, so nobody is asked to stop."
        /// The server's row in Settings' Accounts and About tabs.
        public static let noServerRow = "Sample data, no server"
    }

    /// The words for opening a pairing link (`PairingLink`). For the owner's review; none approved yet.
    public enum PairingLinkWords {
        /// A link that isn't one, or a malformed one.
        public static let refused = "That link isn't a Usual Mail pairing link."

        /// A link to the server this app is paired with.
        public static func alreadyConnected(_ server: String) -> String {
            "This app is already connected to \(server)."
        }

        /// A link to another server: the question's title.
        public static func switchTitle(to new: String, from current: String) -> String {
            "Connect to \(new) instead of \(current)?"
        }

        /// Under the question: what yes does, and that nothing is sent yet.
        public static func switchWords(from current: String) -> String {
            "This app disconnects from \(current) first. Then check the address and code, and press Connect."
        }

        /// Yes, in red.
        public static let disconnect = "Disconnect"
    }
}
