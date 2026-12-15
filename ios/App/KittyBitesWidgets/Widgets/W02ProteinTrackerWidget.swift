import SwiftUI
import WidgetKit

struct W02ProteinTrackerWidget: Widget {
    let kind: String = "W02ProteinTrackerWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: KittyTimelineProvider()) { entry in
            W02ProteinTrackerView(entry: entry)
        }
        .configurationDisplayName("Protein Tracker")
        .description("Daily protein intake, progress ring, and remaining goal.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct W02ProteinTrackerView: View {
    let entry: KittyWidgetEntry
    @Environment(\.widgetFamily) var family
    @Environment(\.colorScheme) var scheme

    var snap: WidgetSnapshotPayload { entry.snapshot }
    var tn: WidgetSnapshotPayload.TodayNutrition { snap.todayNutrition }

    var body: some View {
        Group {
            if family == .systemSmall {
                VStack(spacing: 6) {
                    ringView.frame(width: 72, height: 72)
                    Text(smallLabel)
                        .font(.system(size: 11, weight: .semibold, design: .rounded))
                        .foregroundColor(KittyTheme.textPrimary(scheme))
                        .lineLimit(1)
                    Text(subLabel)
                        .font(.system(size: 9, design: .rounded))
                        .foregroundColor(KittyTheme.textMuted(scheme))
                        .lineLimit(1)
                }
            } else {
                HStack(spacing: 14) {
                    ringView.frame(width: 86, height: 86)
                    VStack(alignment: .leading, spacing: 4) {
                        Text("PROTEIN TRACKER ♡")
                            .font(.system(size: 10, weight: .bold, design: .rounded))
                            .foregroundColor(KittyTheme.textAccent(scheme))
                        Text(smallLabel)
                            .font(.system(size: 16, weight: .bold, design: .rounded))
                            .foregroundColor(KittyTheme.textPrimary(scheme))
                        Text(subLabel)
                            .font(.system(size: 11, design: .rounded))
                            .foregroundColor(KittyTheme.textMuted(scheme))
                            .lineLimit(2)
                        Spacer(minLength: 2)
                        Link(destination: URL(string: "kittybites://diary")!) {
                            Text("Open Food Diary →")
                                .font(.system(size: 11, weight: .bold, design: .rounded))
                                .padding(.horizontal, 10)
                                .padding(.vertical, 5)
                                .background(KittyTheme.strawberry)
                                .foregroundColor(KittyTheme.cocoa)
                                .clipShape(Capsule())
                        }
                    }
                    Spacer(minLength: 0)
                }
            }
        }
        .padding(12)
        .kittyWidgetBackground { KittyTheme.bgCream(scheme) }
        .widgetURL(URL(string: "kittybites://nutrition"))
    }

    private var ringView: some View {
        let protein = snap.authState == "ready" && !snap.privacy.hideNutrition ? tn.proteinG : nil
        let goal = snap.authState == "ready" && !snap.privacy.hideNutrition ? tn.goals.proteinG : nil
        let fraction: Double = {
            guard let p = protein, let g = goal, g > 0 else { return 0 }
            return min(1.0, max(0.0, p / g))
        }()

        return ZStack {
            Circle()
                .stroke(KittyTheme.border, lineWidth: 9)
            if fraction > 0 {
                Circle()
                    .trim(from: 0, to: fraction)
                    .stroke(KittyTheme.cherry, style: StrokeStyle(lineWidth: 9, lineCap: .round))
                    .rotationEffect(.degrees(-90))
            }
            VStack(spacing: 1) {
                Text(protein != nil ? KittyTheme.fmt(protein, "g") : "—")
                    .font(.system(size: 14, weight: .bold, design: .rounded))
                    .foregroundColor(KittyTheme.textPrimary(scheme))
                    .minimumScaleFactor(0.7)
                    .lineLimit(1)
                if let pct = tn.progress.proteinPct, protein != nil {
                    Text("\(pct)%")
                        .font(.system(size: 9, design: .rounded))
                        .foregroundColor(KittyTheme.textMuted(scheme))
                }
            }
        }
    }

    private var smallLabel: String {
        if snap.authState != "ready" { return "Sign in ♡" }
        if snap.privacy.hideNutrition { return "Hidden" }
        if !tn.hasLogs || tn.proteinG == nil { return "No protein logged" }
        return "\(KittyTheme.fmt(tn.proteinG, "g")) logged"
    }

    private var subLabel: String {
        if snap.authState != "ready" { return "Open Kitty Bites" }
        if snap.privacy.hideNutrition { return "Privacy mode enabled" }
        guard let goal = tn.goals.proteinG else { return "No protein goal set" }
        if tn.proteinG == nil { return "Goal: \(KittyTheme.fmt(goal, "g"))" }
        if tn.remaining.proteinExceededBy > 0 {
            return "Goal \(KittyTheme.fmt(goal, "g")) reached (+\(KittyTheme.fmt(tn.remaining.proteinExceededBy, "g"))) ♡"
        }
        return "\(KittyTheme.fmt(tn.remaining.proteinG, "g")) left of \(KittyTheme.fmt(goal, "g"))"
    }
}
