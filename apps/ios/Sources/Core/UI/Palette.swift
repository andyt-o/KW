// Color roles for the Notebook and Professional themes, read from styling.md; views read these through the environment.
import SwiftUI

public enum ThemeName: String, Sendable, CaseIterable {
    case notebook
    case professional
}

public struct Palette: Equatable, Sendable {
    public let paper: Color
    public let surface: Color
    public let ink: Color
    public let inkMuted: Color
    public let line: Color
    public let primary: Color
    public let primaryInk: Color
    public let secondary: Color
    public let danger: Color
    public let radius: CGFloat

    public static func make(_ theme: ThemeName) -> Palette {
        switch theme {
        case .notebook:
            return Palette(
                paper: Color(hex: 0xFAF7F0),
                surface: Color(hex: 0xFFFFFF),
                ink: Color(hex: 0x1F2933),
                inkMuted: Color(hex: 0x52606D),
                line: Color(hex: 0xD9D2C3),
                primary: Color(hex: 0xB5482A),
                primaryInk: Color(hex: 0xFFFFFF),
                secondary: Color(hex: 0x1F6F6B),
                danger: Color(hex: 0xB42318),
                radius: 8
            )
        case .professional:
            return Palette(
                paper: Color(hex: 0xF5F7FA),
                surface: Color(hex: 0xFFFFFF),
                ink: Color(hex: 0x1A202C),
                inkMuted: Color(hex: 0x4A5568),
                line: Color(hex: 0xCBD2DC),
                primary: Color(hex: 0x1D4ED8),
                primaryInk: Color(hex: 0xFFFFFF),
                secondary: Color(hex: 0x0F766E),
                danger: Color(hex: 0xB42318),
                radius: 6
            )
        }
    }
}

public extension Color {
    init(hex: UInt32) {
        self.init(
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255
        )
    }
}

private struct PaletteKey: EnvironmentKey {
    static let defaultValue = Palette.make(.notebook)
}

public extension EnvironmentValues {
    var palette: Palette {
        get { self[PaletteKey.self] }
        set { self[PaletteKey.self] = newValue }
    }
}
