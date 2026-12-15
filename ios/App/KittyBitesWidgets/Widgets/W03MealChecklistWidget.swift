import SwiftUI
import WidgetKit

struct W03MealChecklistWidget: Widget {
    let kind: String = "W03MealChecklistWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: KittyTimelineProvider()) { entry in
            W03MealChecklistView(entry: entry)
        }
        .configurationDisplayName("Today's Meal Checklist")
        .description("Breakfast, lunch, snack, and dinner status with quick access.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}

struct W03MealChecklistView: View {
    let entry: KittyWidgetEntry
    @Environment(\.widgetFamily) var family
    @Environment(\.colorScheme) var scheme

    var snap: WidgetSnapshotPayload { entry.snapshot }

    var body: some View {
        VStack(alignment: .leading, spacing: family == .systemLarge ? 8 : 5) {
            HStack {
                Text("TODAY'S MEALS ♡")
                    .font(.system(size: 10, weight: .bold, design: .rounded))
                    .foregroundColor(KittyTheme.textAccent(scheme))
                Spacer()
                Text(snap.authState == "ready" ? snap.currentDate : "Sign in")
                    .font(.system(size: 9, design: .rounded))
                    .foregroundColor(KittyTheme.textMuted(scheme))
            }

            ForEach(snap.todayMeals) { meal in
                Link(destination: URL(string: snap.authState == "ready" ? meal.deepLink : "kittybites://home")!) {
                    HStack(spacing: 6) {
                        Text(statusIcon(meal.status))
                            .font(.system(size: 12, weight: .bold))
                            .foregroundColor(statusColor(meal.status))
                            .frame(width: 16)

                        VStack(alignment: .leading, spacing: 1) {
                            HStack {
                                Text(meal.slot)
                                    .font(.system(size: 11, weight: .bold, design: .rounded))
                                    .foregroundColor(KittyTheme.textPrimary(scheme))
                                Spacer()
                                if family == .systemSmall {
                                    Text(shortStatus(meal))
                                        .font(.system(size: 9, design: .rounded))
                                        .foregroundColor(KittyTheme.textMuted(scheme))
                                }
                            }
                            if family != .systemSmall {
                                Text(detailLine(meal))
                                    .font(.system(size: 10, design: .rounded))
                                    .foregroundColor(KittyTheme.textMuted(scheme))
                                    .lineLimit(family == .systemLarge ? 2 : 1)
                            }
                        }
                    }
                    .padding(.horizontal, 8)
                    .padding(.vertical, family == .systemLarge ? 8 : 4)
                    .background(KittyTheme.cardSurface(scheme))
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                }
            }
        }
        .padding(12)
        .kittyWidgetBackground { KittyTheme.bgCream(scheme) }
        .widgetURL(URL(string: "kittybites://diary"))
    }

    private func statusIcon(_ s: String) -> String {
        switch s {
        case "eaten": return "♥"
        case "logged": return "●"
        case "planned": return "◔"
        default: return "○"
        }
    }

    private func statusColor(_ s: String) -> Color {
        switch s {
        case "eaten": return KittyTheme.accent
        case "logged": return KittyTheme.cherry
        case "planned": return KittyTheme.muted
        default: return KittyTheme.border
        }
    }

    private func shortStatus(_ m: WidgetSnapshotPayload.MealSlotState) -> String {
        if snap.authState != "ready" { return "—" }
        switch m.status {
        case "eaten": return "Eaten"
        case "logged": return "\(m.loggedCount)"
        case "planned": return "Plan"
        default: return "Empty"
        }
    }

    private func detailLine(_ m: WidgetSnapshotPayload.MealSlotState) -> String {
        if snap.authState != "ready" { return "Sign in to view meals" }
        switch m.status {
        case "eaten":
            let names = m.loggedItems.map(\.name).joined(separator: " + ")
            let suffix = m.isNutritionallyComplete ? "" : " (partial)"
            return "Eaten\(suffix): \(names.isEmpty ? m.plannedItems.map(\.name).joined(separator: " + ") : names)"
        case "logged":
            let items = family == .systemLarge
                ? m.loggedItems.map { "\(Int($0.quantity)) \($0.unit) \($0.name)" }.joined(separator: " · ")
                : m.loggedItems.map(\.name).joined(separator: " + ")
            let suffix = m.isNutritionallyComplete ? "" : " (incomplete nutrition)"
            return "Logged: \(items)\(suffix)"
        case "planned":
            let items = family == .systemLarge
                ? m.plannedItems.map { "\(Int($0.quantity)) \($0.unit) \($0.name)" }.joined(separator: " · ")
                : m.plannedItems.map(\.name).joined(separator: " + ")
            return "Planned: \(items)"
        default:
            return "No meal recorded"
        }
    }
}
