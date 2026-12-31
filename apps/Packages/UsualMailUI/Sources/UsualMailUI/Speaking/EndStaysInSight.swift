import SwiftUI

/// Reply stands at the end of a mail, and the card it is said in (`SpeakCard`) comes over just that. A mail that shows its
/// end then goes on showing it, above the card, as that comes and grows; until the person scrolls.
struct EndStaysInSight: ViewModifier {
    @Binding var scroll: ScrollPosition
    @Environment(SpokenReplies.self) private var spoken: SpokenReplies?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    /// Whether the end was in sight when the card came.
    @State private var keeps = false

    func body(content: Content) -> some View {
        content
            .onScrollGeometryChange(for: Shown.self, of: Shown.init) { old, new in
                guard spoken?.reply != nil, new.height < old.height else { return }
                if old.isAtEnd { keeps = true }
                guard keeps else { return }
                withAnimation(reduceMotion ? nil : Motion.move) { scroll.scrollTo(edge: .bottom) }
            }
            .onScrollPhaseChange { _, phase in
                if phase == .interacting { keeps = false }
            }
            .onChange(of: spoken?.reply == nil) { keeps = false }
    }

    /// How much of the page nothing lies over, and whether its end is there.
    private struct Shown: Equatable {
        let height: CGFloat
        let isAtEnd: Bool

        init(_ geometry: ScrollGeometry) {
            height = geometry.containerSize.height
            isAtEnd =
                geometry.contentOffset.y + geometry.contentInsets.top + height >= geometry.contentSize.height - 1
        }
    }
}
