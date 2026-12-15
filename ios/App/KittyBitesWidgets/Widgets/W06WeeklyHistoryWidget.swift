import SwiftUI
import WidgetKit

struct W06WeeklyHistoryWidget: Widget {
    let kind: String = "W06WeeklyHistoryWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: KittyTimelineProvider()) { entry in
            W06WeeklyHistoryView(entry: entry)
        }
        .configurationDisplayName("Weekly Nutrition History")
        .description("7-day protein and calorie history with averages and missing-data indicators.")
        .supportedFamilies([.systemMedium, .systemLarge])
    }
}

struct W06WeeklyHistoryView: View {
    let entry: KittyWidgetEntry
    @Environment(\.widgetFamily) var family
    @Environment(\.colorScheme) var scheme

    var snap: WidgetSnapshotPayload { entry.snapshot }
    var days: [WidgetSnapshotPayload.HistoryDay] { snap.weeklyHistory.days }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("7-DAY NUTRITION ♡")
                    .font(.system(size: 10, weight: .bold, design: .rounded))
                    .foregroundColor(KittyTheme.textAccent(scheme))
                Spacer()
                Text(avgBadge)
                    .font(.system(size: 9, weight: .semibold, design: .rounded))
                    .padding(.horizontal, 8)
                    .padding(.vertical, 2)
                    .background(KittyTheme.strawberry)
                    .foregroundColor(KittyTheme.cocoa)
                    .clipShape(Capsule())
            }

            if snap.authState != "ready" {
                Spacer()
                Text("Sign in to view your 7-day nutrition history ♡")
                    .font(.system(size: 12, design: .rounded))
                    .foregroundColor(KittyTheme.textPrimary(scheme))
                Spacer()
            } else if snap.privacy.hideNutrition {
                Spacer()
                Text("Nutrition hidden on home screen (privacy mode).")
                    .font(.system(size: 12, design: .rounded))
                    .foregroundColor(KittyTheme.textPrimary(scheme))
                Spacer()
            } else {
                Text("Protein (g) · — indicates unlogged day")
                    .font(.system(size: 9, design: .rounded))
                    .foregroundColor(KittyTheme.textMuted(scheme))
                chartBars(useCalories: false, goal: snap.todayNutrition.goals.proteinG)

                if family == .systemLarge {
                    Text("Calories (kcal)")
                        .font(.system(size: 9, design: .rounded))
                        .foregroundColor(KittyTheme.textMuted(scheme))
                        .padding(.top, 4)
                    chartBars(useCalories: true, goal: snap.todayNutrition.goals.kcal)
                }
            }
        }
        .padding(12)
        .kittyWidgetBackground { KittyTheme.bgCream(scheme) }
        .widgetURL(URL(string: "kittybites://history"))
    }

    private var avgBadge: String {
        if snap.authState != "ready" { return "Sign in" }
        if snap.privacy.hideNutrition { return "Private" }
        let avgs = snap.weeklyHistory.averages
        if avgs.daysWithProtein == 0 && avgs.daysWithKcal == 0 { return "No logs" }
        var parts: [String] = []
        if let p = avgs.avgProteinG { parts.append("Avg \(Int(p))g P") }
        if family == .systemLarge, let k = avgs.avgKcal { parts.append("\(k) kcal") }
        return parts.joined(separator: " · ")
    }

    private func chartBars(useCalories: Bool, goal: Double?) -> some View {
        let vals = days.map { useCalories ? $0.kcal : $0.proteinG }
        let maxVal = max(goal ?? 0, vals.compactMap { $0 }.max() ?? (useCalories ? 1800 : 60), 1)

        return HStack(alignment: .bottom, spacing: 6) {
            ForEach(days) { d in
                let v = useCalories ? d.kcal : d.proteinG
                VStack(spacing: 3) {
                    Spacer(minLength: 0)
                    if !d.hasLogs || v == nil {
                        Text("—")
                            .font(.system(size: 8, design: .rounded))
                            .foregroundColor(KittyTheme.textMuted(scheme))
                        RoundedRectangle(cornerRadius: 2)
                            .fill(KittyTheme.border)
                            .frame(height: 3)
                    } else {
                        let val = v ?? 0
                        Text(useCalories ? "\(Int(val))" : "\(Int(val))g")
                            .font(.system(size: 8, weight: .bold, design: .rounded))
                            .foregroundColor(KittyTheme.textPrimary(scheme))
                            .lineLimit(1)
                            .minimumScaleFactor(0.7)
                        GeometryReader { geo in
                            let h = max(6, geo.size.height * CGFloat(min(1.0, val / maxVal)))
                            VStack {
                                Spacer(minLength: 0)
                                RoundedRectangle(cornerRadius: 6)
                                    .fill(d.isToday ? KittyTheme.cherry : KittyTheme.strawberry)
                                    .frame(height: h)
                            }
                        }
                    }
                    Text(d.dayShort)
                        .font(.system(size: 9, weight: d.isToday ? .bold : .regular, design: .rounded))
                        .foregroundColor(d.isToday ? KittyTheme.cherry : KittyTheme.textMuted(scheme))
                }
                .frame(maxWidth: .infinity)
            }
        }
        .frame(maxHeight: .infinity)
    }
}
