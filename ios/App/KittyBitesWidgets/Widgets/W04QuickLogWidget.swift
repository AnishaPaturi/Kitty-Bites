import SwiftUI
import WidgetKit

struct W04QuickLogWidget: Widget {
    let kind: String = "W04QuickLogWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: KittyTimelineProvider()) { entry in
            W04QuickLogView(entry: entry)
        }
        .configurationDisplayName("Quick Food Logging")
        .description("One-tap shortcuts to log breakfast, lunch, snack, or dinner.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct W04QuickLogView: View {
    let entry: KittyWidgetEntry
    @Environment(\.widgetFamily) var family
    @Environment(\.colorScheme) var scheme

    private let slots: [(String, String, String)] = [
        ("Breakfast", "☀", "kittybites://diary?meal=breakfast&openModal=1"),
        ("Lunch", "🍱", "kittybites://diary?meal=lunch&openModal=1"),
        ("Snack", "🍓", "kittybites://diary?meal=snack&openModal=1"),
        ("Dinner", "🌙", "kittybites://diary?meal=dinner&openModal=1")
    ]

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                KittyMascotView().frame(width: 18, height: 18)
                Text("QUICK FOOD LOG ♡")
                    .font(.system(size: 10, weight: .bold, design: .rounded))
                    .foregroundColor(KittyTheme.textAccent(scheme))
                Spacer()
            }

            if family == .systemSmall {
                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 6) {
                    ForEach(slots, id: \.0) { slot, _, url in
                        shortcutButton(title: slot, url: url)
                    }
                }
            } else {
                HStack(spacing: 6) {
                    ForEach(slots, id: \.0) { slot, _, url in
                        shortcutButton(title: slot, url: url)
                    }
                }
            }
        }
        .padding(12)
        .kittyWidgetBackground { KittyTheme.bgStrawberry(scheme) }
        .widgetURL(URL(string: "kittybites://diary?meal=breakfast&openModal=1"))
    }

    @ViewBuilder
    private func shortcutButton(title: String, url: String) -> some View {
        if #available(iOS 17.0, *) {
            Button(intent: KittyOpenRouteIntent(routeUrl: url)) {
                shortcutLabel(title: title)
            }
            .buttonStyle(.plain)
        } else {
            Link(destination: URL(string: url)!) {
                shortcutLabel(title: title)
            }
        }
    }

    private func shortcutLabel(title: String) -> some View {
        VStack(spacing: 2) {
            Text("＋")
                .font(.system(size: 15, weight: .bold, design: .rounded))
                .foregroundColor(KittyTheme.textAccent(scheme))
            Text(title)
                .font(.system(size: 11, weight: .bold, design: .rounded))
                .foregroundColor(KittyTheme.textPrimary(scheme))
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .padding(.vertical, 6)
        .background(KittyTheme.cardSurface(scheme))
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }
}
