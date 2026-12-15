import SwiftUI
import WidgetKit

struct W08WeeklyPlannerWidget: Widget {
    let kind: String = "W08WeeklyPlannerWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: KittyTimelineProvider()) { entry in
            W08WeeklyPlannerView(entry: entry)
        }
        .configurationDisplayName("Weekly Meal Planner")
        .description("Seven-day meal planning calendar with daily meal indicators.")
        .supportedFamilies([.systemMedium, .systemLarge])
    }
}

struct W08WeeklyPlannerView: View {
    let entry: KittyWidgetEntry
    @Environment(\.widgetFamily) var family
    @Environment(\.colorScheme) var scheme

    var snap: WidgetSnapshotPayload { entry.snapshot }
    var days: [WidgetSnapshotPayload.PlannerDay] { snap.weeklyPlanner.days }
    private let slotOrder = ["Breakfast", "Lunch", "Snack", "Dinner"]

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("7-DAY MEAL PLANNER ♡")
                    .font(.system(size: 10, weight: .bold, design: .rounded))
                    .foregroundColor(KittyTheme.textAccent(scheme))
                Spacer()
                Text("● Plan · ♥ Eaten")
                    .font(.system(size: 9, design: .rounded))
                    .foregroundColor(KittyTheme.textMuted(scheme))
            }

            if snap.authState != "ready" || days.isEmpty {
                Spacer()
                Text(snap.authState == "ready" ? "No planner dates cached yet · Tap to open Planner" : "Sign in to view your 7-day meal planner ♡")
                    .font(.system(size: 12, design: .rounded))
                    .foregroundColor(KittyTheme.textPrimary(scheme))
                Spacer()
            } else {
                HStack(spacing: 4) {
                    ForEach(days) { day in
                        Link(destination: URL(string: day.deepLink)!) {
                            VStack(spacing: 3) {
                                Text(day.dayShort)
                                    .font(.system(size: 9, design: .rounded))
                                    .foregroundColor(KittyTheme.textMuted(scheme))
                                Text(day.dayNum)
                                    .font(.system(size: 13, weight: .bold, design: .rounded))
                                    .foregroundColor(KittyTheme.textPrimary(scheme))
                                Text(slotDots(day))
                                    .font(.system(size: 9, weight: .bold))
                                    .foregroundColor(KittyTheme.cherry)
                                    .lineLimit(1)
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 6)
                            .background(day.isToday ? KittyTheme.strawberry : KittyTheme.cardSurface(scheme))
                            .clipShape(RoundedRectangle(cornerRadius: 10))
                        }
                    }
                }

                if family == .systemLarge {
                    VStack(alignment: .leading, spacing: 5) {
                        ForEach(days.prefix(5)) { day in
                            Link(destination: URL(string: day.deepLink)!) {
                                HStack(spacing: 6) {
                                    Text(day.isToday ? "Today" : "\(day.dayShort) \(day.dayNum)")
                                        .font(.system(size: 10, weight: .bold, design: .rounded))
                                        .foregroundColor(KittyTheme.textAccent(scheme))
                                        .frame(width: 48, alignment: .leading)
                                    Text(day.dayMode == "office" ? "💼" : "🏡")
                                        .font(.system(size: 10))
                                    Text(daySummaryLine(day))
                                        .font(.system(size: 10, design: .rounded))
                                        .foregroundColor(KittyTheme.textPrimary(scheme))
                                        .lineLimit(1)
                                    Spacer(minLength: 0)
                                }
                            }
                        }
                    }
                    .padding(8)
                    .background(KittyTheme.cardSurface(scheme))
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                }

                Spacer(minLength: 0)
            }
        }
        .padding(12)
        .kittyWidgetBackground { KittyTheme.bgCream(scheme) }
        .widgetURL(URL(string: "kittybites://planner?date=\(snap.currentDate)")!)
    }

    private func slotDots(_ day: WidgetSnapshotPayload.PlannerDay) -> String {
        slotOrder.map { s in
            switch day.slotStatuses[s] {
            case "eaten": return "♥"
            case "logged": return "◐"
            case "planned": return "●"
            default: return "·"
            }
        }.joined()
    }

    private func daySummaryLine(_ day: WidgetSnapshotPayload.PlannerDay) -> String {
        let items = slotOrder.compactMap { s -> String? in
            guard let txt = day.slotSummaries[s], !txt.isEmpty else { return nil }
            return "\(s.prefix(1)): \(txt)"
        }
        return items.isEmpty ? "No meals planned" : items.joined(separator: " · ")
    }
}
