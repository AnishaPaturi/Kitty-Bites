import SwiftUI
import WidgetKit

struct W07KittyCompanionWidget: Widget {
    let kind: String = "W07KittyCompanionWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: KittyTimelineProvider()) { entry in
            W07KittyCompanionView(entry: entry)
        }
        .configurationDisplayName("Kitty Companion")
        .description("Gentle food journal reminders and meal prompts from Kitty.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct W07KittyCompanionView: View {
    let entry: KittyWidgetEntry
    @Environment(\.widgetFamily) var family
    @Environment(\.colorScheme) var scheme

    var comp: WidgetSnapshotPayload.CompanionState { entry.snapshot.kittyCompanion }

    var body: some View {
        Group {
            if family == .systemSmall {
                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        KittyMascotView().frame(width: 42, height: 42)
                        Spacer()
                        Text("♡")
                            .font(.system(size: 14, weight: .bold))
                            .foregroundColor(KittyTheme.cherry)
                    }
                    Text(comp.message)
                        .font(.system(size: 12, weight: .bold, design: .rounded))
                        .foregroundColor(KittyTheme.textPrimary(scheme))
                        .lineLimit(3)
                    Spacer(minLength: 0)
                }
            } else {
                HStack(spacing: 12) {
                    KittyMascotView().frame(width: 64, height: 64)
                    VStack(alignment: .leading, spacing: 4) {
                        Text("KITTY COMPANION ♡")
                            .font(.system(size: 10, weight: .bold, design: .rounded))
                            .foregroundColor(KittyTheme.textAccent(scheme))
                        Text(comp.message)
                            .font(.system(size: 14, weight: .bold, design: .rounded))
                            .foregroundColor(KittyTheme.textPrimary(scheme))
                            .lineLimit(3)
                        if !comp.subtitle.isEmpty {
                            Text(comp.subtitle)
                                .font(.system(size: 11, design: .rounded))
                                .foregroundColor(KittyTheme.textMuted(scheme))
                                .lineLimit(1)
                        }
                    }
                    Spacer(minLength: 0)
                }
            }
        }
        .padding(12)
        .kittyWidgetBackground { KittyTheme.bgLavender(scheme) }
        .widgetURL(URL(string: comp.targetDeepLink) ?? URL(string: "kittybites://kitty")!)
    }
}
