// Liquid Glass surface for iOS 26 and later, Material below it, and a solid palette fill when transparency is reduced or contrast is increased.
import SwiftUI

public struct GlassSurface<S: Shape>: ViewModifier {
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    @Environment(\.colorSchemeContrast) private var contrast
    @Environment(\.palette) private var palette

    private let shape: S

    public init(shape: S) {
        self.shape = shape
    }

    public func body(content: Content) -> some View {
        if reduceTransparency || contrast == .increased {
            content.background(palette.surface, in: shape)
        } else if #available(iOS 26, macOS 26, *) {
            content.glassEffect(.regular, in: shape)
        } else {
            content.background(.ultraThinMaterial, in: shape)
        }
    }
}

public extension View {
    func glassSurface<S: Shape>(in shape: S) -> some View {
        modifier(GlassSurface(shape: shape))
    }
}
