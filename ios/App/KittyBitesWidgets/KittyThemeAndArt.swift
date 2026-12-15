import SwiftUI
import WidgetKit

enum KittyTheme {
    static let strawberry = Color(red: 248 / 255, green: 200 / 255, blue: 220 / 255)
    static let strawberrySoft = Color(red: 252 / 255, green: 231 / 255, blue: 238 / 255)
    static let cherry = Color(red: 232 / 255, green: 117 / 255, blue: 152 / 255)
    static let accent = Color(red: 168 / 255, green: 62 / 255, blue: 101 / 255)
    static let cream = Color(red: 1.0, green: 248 / 255, blue: 242 / 255)
    static let sage = Color(red: 216 / 255, green: 232 / 255, blue: 211 / 255)
    static let sageText = Color(red: 70 / 255, green: 87 / 255, blue: 67 / 255)
    static let lavender = Color(red: 232 / 255, green: 221 / 255, blue: 245 / 255)
    static let cocoa = Color(red: 101 / 255, green: 75 / 255, blue: 80 / 255)
    static let muted = Color(red: 136 / 255, green: 98 / 255, blue: 109 / 255)
    static let border = Color(red: 241 / 255, green: 220 / 255, blue: 227 / 255)

    static func bgCream(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(red: 42 / 255, green: 31 / 255, blue: 35 / 255) : cream
    }

    static func bgStrawberry(_ scheme: ColorScheme) -> LinearGradient {
        if scheme == .dark {
            return LinearGradient(
                colors: [Color(red: 74 / 255, green: 46 / 255, blue: 57 / 255), Color(red: 56 / 255, green: 38 / 255, blue: 45 / 255)],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
        }
        return LinearGradient(colors: [strawberry, strawberrySoft], startPoint: .topLeading, endPoint: .bottomTrailing)
    }

    static func bgLavender(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(red: 60 / 255, green: 49 / 255, blue: 75 / 255) : lavender
    }

    static func cardSurface(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(red: 54 / 255, green: 40 / 255, blue: 46 / 255) : Color.white.opacity(0.92)
    }

    static func textPrimary(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(red: 1.0, green: 242 / 255, blue: 246 / 255) : cocoa
    }

    static func textMuted(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(red: 216 / 255, green: 183 / 255, blue: 194 / 255) : muted
    }

    static func textAccent(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? strawberry : accent
    }

    static func fmt(_ v: Double?, unit: String) -> String {
        guard let v = v else { return "—" }
        let formatted = v.truncatingRemainder(dividingBy: 1) == 0 ? "\(Int(v))" : String(format: "%.1f", v)
        return "\(formatted) \(unit)"
    }
}

/// Original Kitty illustration rendered natively in SwiftUI matching public/kitty.svg.
struct KittyMascotView: View {
    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width
            let h = geo.size.height
            let sx = w / 192.0
            let sy = h / 192.0

            ZStack {
                RoundedRectangle(cornerRadius: 45 * sx)
                    .fill(KittyTheme.strawberry)

                // Cat head and ears
                Path { p in
                    p.move(to: CGPoint(x: 36 * sx, y: 89 * sy))
                    p.addLine(to: CGPoint(x: 36 * sx, y: 39 * sy))
                    p.addQuadCurve(to: CGPoint(x: 52 * sx, y: 36 * sy), control: CGPoint(x: 38 * sx, y: 25 * sy))
                    p.addLine(to: CGPoint(x: 77 * sx, y: 56 * sy))
                    p.addQuadCurve(to: CGPoint(x: 116 * sx, y: 56 * sy), control: CGPoint(x: 96 * sx, y: 49 * sy))
                    p.addLine(to: CGPoint(x: 144 * sx, y: 36 * sy))
                    p.addQuadCurve(to: CGPoint(x: 158 * sx, y: 45 * sy), control: CGPoint(x: 158 * sx, y: 25 * sy))
                    p.addLine(to: CGPoint(x: 158 * sx, y: 91 * sy))
                    p.addQuadCurve(to: CGPoint(x: 96 * sx, y: 155 * sy), control: CGPoint(x: 177 * sx, y: 145 * sy))
                    p.addQuadCurve(to: CGPoint(x: 36 * sx, y: 89 * sy), control: CGPoint(x: 15 * sx, y: 145 * sy))
                    p.closeSubpath()
                }
                .fill(Color(red: 1.0, green: 250 / 255, blue: 244 / 255))

                Path { p in
                    p.move(to: CGPoint(x: 36 * sx, y: 89 * sy))
                    p.addLine(to: CGPoint(x: 36 * sx, y: 39 * sy))
                    p.addQuadCurve(to: CGPoint(x: 52 * sx, y: 36 * sy), control: CGPoint(x: 38 * sx, y: 25 * sy))
                    p.addLine(to: CGPoint(x: 77 * sx, y: 56 * sy))
                    p.addQuadCurve(to: CGPoint(x: 116 * sx, y: 56 * sy), control: CGPoint(x: 96 * sx, y: 49 * sy))
                    p.addLine(to: CGPoint(x: 144 * sx, y: 36 * sy))
                    p.addQuadCurve(to: CGPoint(x: 158 * sx, y: 45 * sy), control: CGPoint(x: 158 * sx, y: 25 * sy))
                    p.addLine(to: CGPoint(x: 158 * sx, y: 91 * sy))
                    p.addQuadCurve(to: CGPoint(x: 96 * sx, y: 155 * sy), control: CGPoint(x: 177 * sx, y: 145 * sy))
                    p.addQuadCurve(to: CGPoint(x: 36 * sx, y: 89 * sy), control: CGPoint(x: 15 * sx, y: 145 * sy))
                    p.closeSubpath()
                }
                .stroke(KittyTheme.cocoa, lineWidth: max(1.5, 4 * sx))

                // Eyes
                Ellipse()
                    .fill(KittyTheme.cocoa)
                    .frame(width: 10 * sx, height: 16 * sy)
                    .position(x: 70 * sx, y: 104 * sy)
                Ellipse()
                    .fill(KittyTheme.cocoa)
                    .frame(width: 10 * sx, height: 16 * sy)
                    .position(x: 122 * sx, y: 104 * sy)

                // Nose
                Ellipse()
                    .fill(Color(red: 229 / 255, green: 179 / 255, blue: 94 / 255))
                    .frame(width: 16 * sx, height: 10 * sy)
                    .position(x: 96 * sx, y: 118 * sy)

                // Bow
                Path { p in
                    p.move(to: CGPoint(x: 126 * sx, y: 54 * sy))
                    p.addQuadCurve(to: CGPoint(x: 103 * sx, y: 58 * sy), control: CGPoint(x: 99 * sx, y: 20 * sy))
                    p.addQuadCurve(to: CGPoint(x: 126 * sx, y: 64 * sy), control: CGPoint(x: 103 * sx, y: 77 * sy))
                    p.addQuadCurve(to: CGPoint(x: 155 * sx, y: 53 * sy), control: CGPoint(x: 153 * sx, y: 84 * sy))
                    p.addQuadCurve(to: CGPoint(x: 126 * sx, y: 54 * sy), control: CGPoint(x: 156 * sx, y: 32 * sy))
                }
                .fill(KittyTheme.cherry)

                Circle()
                    .fill(KittyTheme.strawberry)
                    .frame(width: 14 * sx, height: 14 * sy)
                    .position(x: 128 * sx, y: 59 * sy)
            }
        }
        .aspectRatio(1, contentMode: .fit)
    }
}

extension View {
    @ViewBuilder
    func kittyWidgetBackground<V: View>(@ViewBuilder _ bg: () -> V) -> some View {
        if #available(iOS 17.0, *) {
            self.containerBackground(for: .widget) {
                bg()
            }
        } else {
            self.background(bg())
        }
    }
}
