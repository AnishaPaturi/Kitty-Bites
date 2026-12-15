import SwiftUI
import WidgetKit

struct W01DailyNutritionWidget: Widget {
    let kind: String = "W01DailyNutritionWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: KittyTimelineProvider()) { entry in
            W01DailyNutritionView(entry: entry)
        }
        .configurationDisplayName("Daily Nutrition")
        .description("Today's calories, protein, macros, and optional goal progress.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}

struct W01DailyNutritionView: View {
    let entry: KittyWidgetEntry
    @Environment(\.widgetFamily) var family
    @Environment(\.colorScheme) var scheme

    var snap: WidgetSnapshotPayload { entry.snapshot }
    var tn: WidgetSnapshotPayload.TodayNutrition { snap.todayNutrition }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                KittyMascotView().frame(width: 18, height: 18)
                Text("DAILY NUTRITION ♡")
                    .font(.system(size: 10, weight: .bold, design: .rounded))
                    .foregroundColor(KittyTheme.textAccent(scheme))
                Spacer()
                Text(statusBadgeText)
                    .font(.system(size: 9, weight: .semibold, design: .rounded))
                    .padding(.horizontal, 6)
                    .padding(.vertical, 2)
                    .background(KittyTheme.sage)
                    .foregroundColor(KittyTheme.sageText)
                    .clipShape(Capsule())
            }

            if snap.authState != "ready" {
                Spacer()
                Text(snap.authState == "signed_out" ? "Sign in to view today's nutrition ♡" : "Finish kitchen setup to start tracking ♡")
                    .font(.system(size: 12, weight: .medium, design: .rounded))
                    .foregroundColor(KittyTheme.textPrimary(scheme))
                Spacer()
            } else if snap.privacy.hideNutrition {
                Spacer()
                Text("Nutrition hidden on home screen (privacy mode).")
                    .font(.system(size: 12, weight: .medium, design: .rounded))
                    .foregroundColor(KittyTheme.textPrimary(scheme))
                Spacer()
            } else {
                HStack(spacing: 6) {
                    metricCard(title: "Calories", value: tn.hasLogs ? KittyTheme.fmt(tn.kcal, "kcal") : "—", pct: tn.progress.kcalPct)
                    metricCard(title: "Protein", value: tn.hasLogs ? KittyTheme.fmt(tn.proteinG, "g") : "—", pct: tn.progress.proteinPct)
                }

                if family != .systemSmall {
                    HStack(spacing: 6) {
                        miniMacro(title: "Carbs", value: tn.hasLogs ? KittyTheme.fmt(tn.carbsG, "g") : "—")
                        miniMacro(title: "Fat", value: tn.hasLogs ? KittyTheme.fmt(tn.fatG, "g") : "—")
                        miniMacro(title: "Fibre", value: tn.hasLogs ? KittyTheme.fmt(tn.fibreG, "g") : "—")
                    }
                }

                if family == .systemLarge {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("\(tn.entryCount) food \(tn.entryCount == 1 ? "entry" : "entries") · \(snap.currentDate)")
                            .font(.system(size: 11, weight: .bold, design: .rounded))
                            .foregroundColor(KittyTheme.textPrimary(scheme))
                        ForEach(snap.todayMeals) { m in
                            HStack {
                                Text(m.slot)
                                    .font(.system(size: 11, weight: .semibold, design: .rounded))
                                Spacer()
                                Text(mealBadge(m))
                                    .font(.system(size: 10, design: .rounded))
                                    .foregroundColor(KittyTheme.textMuted(scheme))
                            }
                        }
                    }
                    .padding(8)
                    .background(KittyTheme.cardSurface(scheme))
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                }

                Spacer(minLength: 0)
                Text(footerText)
                    .font(.system(size: 9, design: .rounded))
                    .foregroundColor(KittyTheme.textMuted(scheme))
                    .lineLimit(1)
            }
        }
        .padding(12)
        .kittyWidgetBackground { KittyTheme.bgStrawberry(scheme) }
        .widgetURL(URL(string: "kittybites://nutrition"))
    }

    private var statusBadgeText: String {
        if snap.authState == "signed_out" { return "Sign in" }
        if entry.isNewCalendarDay { return "New day" }
        if snap.sync.isStale { return "Offline" }
        if tn.hasIncompleteNutrition { return "Partial" }
        return "Synced"
    }

    private var footerText: String {
        if !tn.hasLogs { return "No meals logged today yet · Tap to log" }
        if tn.hasIncompleteNutrition { return "Partial data (unknown values stay —) · \(snap.currentDate)" }
        return "Updated · \(snap.currentDate)"
    }

    private func mealBadge(_ m: WidgetSnapshotPayload.MealSlotState) -> String {
        switch m.status {
        case "eaten": return "♥ Eaten"
        case "logged": return "● \(m.loggedCount) logged"
        case "planned": return "◔ Planned"
        default: return "○ Empty"
        }
    }

    private func metricCard(title: String, value: String, pct: Int?) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(title)
                .font(.system(size: 10, design: .rounded))
                .foregroundColor(KittyTheme.textMuted(scheme))
            Text(value)
                .font(.system(size: 15, weight: .bold, design: .rounded))
                .foregroundColor(KittyTheme.textPrimary(scheme))
                .minimumScaleFactor(0.75)
                .lineLimit(1)
            if let pct = pct {
                ProgressView(value: Double(min(100, max(0, pct))), total: 100)
                    .tint(KittyTheme.accent)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(8)
        .background(KittyTheme.cardSurface(scheme))
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    private func miniMacro(title: String, value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title)
                .font(.system(size: 9, design: .rounded))
                .foregroundColor(KittyTheme.textMuted(scheme))
            Text(value)
                .font(.system(size: 12, weight: .bold, design: .rounded))
                .foregroundColor(KittyTheme.textPrimary(scheme))
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(6)
        .background(KittyTheme.cardSurface(scheme))
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }
}
