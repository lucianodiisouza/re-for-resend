import SwiftUI

// The app's semantic tokens (src/theme/tokens.ts). Same layout in both themes; only these change.
struct RePalette {
  let bg, surface, border, divider, fill, text, muted, hi, ok, info, warn, warnBg: Color
  var isDark = false

  static let light = RePalette(
    bg: Color(hex: 0xF5F5F2), surface: Color(hex: 0xFFFFFF), border: Color(hex: 0xE6E6E1),
    divider: Color(hex: 0xEEEEEA), fill: Color(hex: 0xE4E4DF), text: Color(hex: 0x111113),
    muted: Color(hex: 0x6B6B72), hi: Color(hex: 0x111113), ok: Color(hex: 0x15803D),
    info: Color(hex: 0x1D4ED8), warn: Color(hex: 0xC2410C), warnBg: Color(hex: 0xFFEDD5))

  static let dark = RePalette(
    bg: Color(hex: 0x0B0B0C), surface: Color(hex: 0x151517), border: Color(hex: 0x26262A),
    divider: Color(hex: 0x1E1E21), fill: Color(hex: 0x2E2E33), text: Color(hex: 0xF2F2F0),
    muted: Color(hex: 0x9A9AA2), hi: Color(hex: 0xE8FF59), ok: Color(hex: 0x4ADE80),
    info: Color(hex: 0x60A5FA), warn: Color(hex: 0xFB923C), warnBg: Color(hex: 0x2A1A0E), isDark: true)

  // The app's theme setting wins; "system" (and no summary yet) follows the home screen.
  static func resolve(_ pref: String?, _ system: ColorScheme) -> RePalette {
    switch pref {
    case "light": return .light
    case "dark": return .dark
    default: return system == .dark ? .dark : .light
    }
  }
}

enum ReBrand {
  static let ink = Color(hex: 0x111113)
  static let lime = Color(hex: 0xE8FF59)
  static let paper = Color.white
}

extension Color {
  init(hex: UInt32) {
    self.init(
      .sRGB, red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255,
      blue: Double(hex & 0xFF) / 255, opacity: 1)
  }
}

// Geist for UI, Geist Mono for every number, bundled with the extension (Info.plist UIAppFonts).
enum ReFont {
  static func ui(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font {
    switch weight {
    case .bold: return .custom("Geist-Bold", size: size)
    case .semibold, .medium: return .custom("Geist-SemiBold", size: size)
    default: return .custom("Geist-Regular", size: size)
    }
  }

  static func mono(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font {
    weight == .regular ? .custom("GeistMono-Regular", size: size) : .custom("GeistMono-Medium", size: size)
  }
}

// App icon A (wordmark). Below 24pt the wordmark is unreadable, so the ":" glyph stands in.
struct ReBadge: View {
  var size: CGFloat = 18
  // A hairline so the black square still reads on black (Dynamic Island, dark lock screen).
  var edge = false

  var body: some View {
    RoundedRectangle(cornerRadius: size * 0.28, style: .continuous)
      .fill(ReBrand.ink)
      .frame(width: size, height: size)
      .overlay {
        if size >= 24 {
          (Text("re").foregroundColor(ReBrand.paper) + Text(":").foregroundColor(ReBrand.lime))
            .font(ReFont.ui(size * 0.37, .bold))
            .tracking(-size * 0.02)
        } else {
          ReGlyph(dot: max(2.5, size * 0.15))
        }
      }
      .overlay {
        if edge {
          RoundedRectangle(cornerRadius: size * 0.28, style: .continuous).strokeBorder(Color.white.opacity(0.07), lineWidth: 1)
        }
      }
  }
}

// The ":" on its own: two lime dots.
struct ReGlyph: View {
  var dot: CGFloat = 3
  var color: Color = ReBrand.lime

  var body: some View {
    VStack(spacing: dot) {
      Circle().fill(color).frame(width: dot, height: dot)
      Circle().fill(color).frame(width: dot, height: dot)
    }
  }
}

// Text scales with Dynamic Type up to a size the fixed widget and Live Activity frames can hold;
// values also shrink to fit (minimumScaleFactor) before anything clips.
extension View {
  func reTextSizeLimit() -> some View { dynamicTypeSize(.xSmall ... .xxLarge) }
}
