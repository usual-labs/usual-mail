import SwiftUI
import UsualMailKit

/// "While your mail comes in": ten slides on what Usual Mail does, nine on a server without Tasks, which has no Tasks
/// tab (`tour(tasks:)`; arrows, dots, and the left and right keys), each
/// with its clip of the feature (`TourClip`: this app on the tour's sample, looping; still with Reduce Motion on), and
/// at the foot how the first sorting goes and "Go to Home", which is always there. On the Mac the clip is the window,
/// as wide as the card; on the iPhone it is the phone's screen standing up, in the card's middle.
struct WhileWaitingStep: View {
    let home: () -> Void
    @Environment(MailStore.self) private var store
    /// The slide on show, by its clip's name, so it stays the same slide when the tour gains or loses Tasks'; nil for
    /// the first.
    @State private var current: String?

    /// The slides shown with their clips: without the Tasks slide on a server without Tasks.
    static func tour(tasks: Bool) -> [(slide: Onboarding.Slide, clip: TourClip)] {
        zip(Onboarding.slides, TourClip.all)
            .filter { tasks || $0.0 != Onboarding.tasksSlide }
            .map { (slide: $0, clip: $1) }
    }

    private var tour: [(slide: Onboarding.Slide, clip: TourClip)] { Self.tour(tasks: store.hasTasks) }
    /// The slide shown (`position(of:in:)`).
    private var shown: Int { Self.position(of: current, in: tour) }

    /// Where the slide whose clip is `resource` is in `tour`: its own place; when the tour no longer has it (Tasks'
    /// slide, the server's word on Tasks turning false), the place of the slide after it; the first with none chosen.
    /// By identity rather than by index, so a slide doesn't change under the person when Tasks' slide comes or goes
    /// before it (the final review of 2026-12-05).
    static func position(of resource: String?, in tour: [(slide: Onboarding.Slide, clip: TourClip)]) -> Int {
        guard let resource else { return 0 }
        if let place = tour.firstIndex(where: { $0.clip.resource == resource }) { return place }
        let order = TourClip.all.map(\.resource)
        guard let rank = order.firstIndex(of: resource) else { return 0 }
        return tour.firstIndex { (order.firstIndex(of: $0.clip.resource) ?? 0) > rank } ?? max(0, tour.count - 1)
    }
    /// This app's clips' proportions: the Mac's window, or the iPhone's screen.
    private static let aspect: CGFloat = TourClip.aspect
    /// What the card takes beside the clip: its own padding, and on the iPhone its 16 from the screen's edges (it overflowed
    /// a 402-point screen before, seen 2026-11-25).
    #if os(iOS)
        private static let sideRoom: CGFloat = 48 + 32
        /// The tallest the iPhone's clip stands, and what the card's words, dots and foot take below it, with room above
        /// the card.
        private static let phoneClipHeight: CGFloat = 500
        private static let besideClip: CGFloat = 250
    #else
        private static let sideRoom: CGFloat = 48
    #endif

    var body: some View {
        GeometryReader { geometry in
            // Never below nothing, as when the reader's first size is zero.
            #if os(iOS)
                // As tall as the screen leaves beside the card's other parts, as wide as that makes it.
                let clipHeight = max(0, min(Self.phoneClipHeight, geometry.size.height - Self.besideClip))
                let width = max(0, min(geometry.size.width - Self.sideRoom, clipHeight * Self.aspect))
                let cardWidth = max(0, geometry.size.width - 32)
                // The phone's own corners, at the clip's size.
                let corner = width * 0.13
            #else
                // As wide as the mail card, smaller in a short window, so the whole step stays on screen.
                let width = max(
                    0,
                    min(652, geometry.size.width - Self.sideRoom, max(300, (geometry.size.height - 320) * Self.aspect)))
                let cardWidth = width + 48
                let corner: CGFloat = 10
            #endif
            VStack(alignment: .leading, spacing: 16) {
                // One player a slide, crossfading as the slide changes, so a clip always starts from its beginning.
                ZStack {
                    TourClipView(clip: tour[shown].clip)
                        .id(tour[shown].clip.resource)
                        .transition(.opacity)
                }
                .frame(width: width, height: width / Self.aspect)
                .background(Theme.card)
                .clipShape(RoundedRectangle(cornerRadius: corner, style: .continuous))
                .overlay { RoundedRectangle(cornerRadius: corner, style: .continuous).strokeBorder(Theme.hairline) }
                .frame(maxWidth: .infinity)
                .accessibilityElement()
                .accessibilityLabel("A short clip of this in Usual Mail")
                HStack(alignment: .center, spacing: 12) {
                    arrow("chevron.left", label: "Previous", key: .leftArrow, enabled: shown > 0) { show(shown - 1) }
                    VStack(alignment: .leading, spacing: 4) {
                        Text(tour[shown].slide.title)
                            .font(Theme.sans(16, weight: .medium))
                            .foregroundStyle(Theme.ink)
                        StepText(tour[shown].slide.line)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .id(tour[shown].clip.resource)
                    .transition(.blurReveal)
                    arrow("chevron.right", label: "Next", key: .rightArrow, enabled: shown < tour.count - 1) {
                        show(shown + 1)
                    }
                }
                .frame(minHeight: 48)
                dots
                Divider().opacity(0.5)
                HStack(alignment: .center) {
                    Text(
                        verbatim: Onboarding.progressWords(
                            status: store.aiStatus, inboxes: store.lists.inboxes, company: company)
                    )
                    .font(Theme.sans(12))
                    .foregroundStyle(Theme.secondary)
                    .contentTransition(.opacity)
                    Spacer(minLength: 12)
                    PrimaryButton(title: "Go to Home", action: home)
                }
            }
            .onboardingCard(width: cardWidth)
            .revealOnAppear()
            .frame(width: geometry.size.width, height: geometry.size.height, alignment: OnboardingLayout.cardAlignment)
        }
    }

    /// Whom the server's key is from, for the progress line's words on a stuck AI: "Vercel", "OpenRouter", or a service
    /// the server names this app doesn't know by its own name.
    private var company: String? {
        guard let settings = store.aiSettings, let connection = settings.connection else { return nil }
        return settings.service(connection)?.company ?? connection.company
    }

    private var dots: some View {
        HStack(spacing: 8) {
            ForEach(tour.indices, id: \.self) { slide in
                Button {
                    show(slide)
                } label: {
                    SlideDot(current: slide == shown)
                }
                .buttonStyle(PlainControlStyle())
                .accessibilityLabel("Slide \(slide + 1) of \(tour.count)")
                .accessibilityAddTraits(slide == shown ? .isSelected : [])
            }
        }
        .frame(maxWidth: .infinity)
    }

    private func arrow(
        _ symbol: String, label: String, key: KeyEquivalent, enabled: Bool, action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            SlideArrow(symbol: symbol)
        }
        .buttonStyle(PlainControlStyle())
        .keyboardShortcut(key, modifiers: [])
        .disabled(!enabled)
        .opacity(enabled ? 1 : 0.35)
        .accessibilityLabel(label)
    }

    private func show(_ slide: Int) {
        guard tour.indices.contains(slide) else { return }
        withAnimation(Motion.reveal) { current = tour[slide].clip.resource }
    }
}

/// A carousel arrow: a white circle on the card, brighter under the pointer.
private struct SlideArrow: View {
    let symbol: String
    @Environment(\.isControlHovered) private var hovered

    var body: some View {
        Image(systemName: symbol)
            .font(.system(size: 12, weight: .semibold))
            .foregroundStyle(Theme.icon)
            .frame(width: 32, height: 32)
            .background(Color.white.opacity(hovered ? 0.95 : 0.7), in: Circle())
            .overlay { Circle().strokeBorder(Theme.hairline) }
    }
}

/// A carousel dot: dark for the slide shown, darker under the pointer for the others.
private struct SlideDot: View {
    let current: Bool
    @Environment(\.isControlHovered) private var hovered

    var body: some View {
        Circle()
            .fill(Theme.ink.opacity(current ? 0.8 : hovered ? 0.45 : 0.2))
            .frame(width: 6, height: 6)
            .padding(3)
            .contentShape(Rectangle())
    }
}
