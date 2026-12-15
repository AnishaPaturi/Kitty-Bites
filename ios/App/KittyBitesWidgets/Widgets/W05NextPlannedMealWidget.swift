import SwiftUI
import WidgetKit

struct W05NextPlannedMealWidget: Widget {
    let kind: String = "W05NextPlannedMealWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: KittyTimelineProvider()) { entry in
            W05NextPlannedMealView(entry: entry)
        }
        .configurationDisplayName("Next Planned Meal")
        .description("View your next upcoming planned meal and mark it as eaten.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct W05NextPlannedMealView: View {
    let entry: KittyWidgetEntry
    @Environment(\.widgetFamily) var family
    @Environment(\.colorScheme) var scheme

    var snap: WidgetSnapshotPayload { entry.snapshot }
    var nm: WidgetSnapshotPayload.NextPlannedMealState { snap.nextPlannedMeal }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(nm.available && snap.authState == "ready" ? "NEXT · \((nm.slot ?? "Meal").uppercased()) ♡" : "NEXT PLANNED MEAL ♡")
                    .font(.system(size: 10, weight: .bold, design: .rounded))
                    .foregroundColor(KittyTheme.textAccent(scheme))
                    .lineLimit(1)
                Spacer()
                if nm.available, snap.authState == "ready", let mode = nm.dayMode {
                    Text(mode == "office" ? "Office" : "Home")
                        .font(.system(size: 9, weight: .semibold, design: .rounded))
                        .padding(.horizontal, 6)
                        .padding(.vertical, 2)
                        .background(KittyTheme.strawberry)
                        .foregroundColor(KittyTheme.cocoa)
                        .clipShape(Capsule())
                }
            }

            if snap.authState != "ready" || !nm.available {
                Spacer(minLength: 2)
                Text(nm.allCompleted ? "All caught up ♡" : "Nothing planned yet")
                    .font(.system(size: 14, weight: .bold, design: .rounded))
                    .foregroundColor(KittyTheme.textPrimary(scheme))
                Text(nm.emptyMessage ?? "Open Planner to add today's meals.")
                    .font(.system(size: 11, design: .rounded))
                    .foregroundColor(KittyTheme.textMuted(scheme))
                    .lineLimit(2)
                Spacer(minLength: 2)
                openButton(title: snap.authState == "ready" ? "Open Planner" : "Sign in", url: nm.openDeepLink)
            } else {
                Text(nm.summaryText)
                    .font(.system(size: 14, weight: .bold, design: .rounded))
                    .foregroundColor(KittyTheme.textPrimary(scheme))
                    .lineLimit(2)

                Text(detailsLine)
                    .font(.system(size: 10, design: .rounded))
                    .foregroundColor(KittyTheme.textMuted(scheme))
                    .lineLimit(2)

                Spacer(minLength: 2)

                HStack(spacing: 8) {
                    openButton(title: "Open", url: nm.openDeepLink)
                    if let consumeUrl = nm.consumeDeepLink {
                        markEatenButton(url: consumeUrl)
                    }
                }
            }
        }
        .padding(12)
        .kittyWidgetBackground { KittyTheme.bgCream(scheme) }
        .widgetURL(URL(string: nm.openDeepLink))
    }

    private var detailsLine: String {
        let qtyStr = nm.items.map { "\(Int($0.quantity)) \($0.unit) \($0.name)" }.joined(separator: " · ")
        if snap.privacy.hideNutrition { return qtyStr }
        var extras: [String] = []
        if let k = nm.estimatedNutrition.kcal { extras.append("\(Int(k)) kcal") }
        if let p = nm.estimatedNutrition.proteinG { extras.append("\(Int(p))g P") }
        return extras.isEmpty ? qtyStr : "\(qtyStr) · \(extras.joined(separator: " · "))"
    }

    @ViewBuilder
    private func openButton(title: String, url: String) -> some View {
        if #available(iOS 17.0, *) {
            Button(intent: KittyOpenRouteIntent(routeUrl: url)) {
                Text(title)
                    .font(.system(size: 11, weight: .bold, design: .rounded))
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                    .background(KittyTheme.strawberry)
                    .foregroundColor(KittyTheme.cocoa)
                    .clipShape(Capsule())
            }
            .buttonStyle(.plain)
        } else {
            Link(destination: URL(string: url)!) {
                Text(title)
                    .font(.system(size: 11, weight: .bold, design: .rounded))
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                    .background(KittyTheme.strawberry)
                    .foregroundColor(KittyTheme.cocoa)
                    .clipShape(Capsule())
            }
        }
    }

    @ViewBuilder
    private func markEatenButton(url: String) -> some View {
        if #available(iOS 17.0, *) {
            Button(intent: KittyMarkMealEatenIntent(consumeUrl: url)) {
                Text("✓ Mark eaten")
                    .font(.system(size: 11, weight: .bold, design: .rounded))
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                    .background(KittyTheme.accent)
                    .foregroundColor(.white)
                    .clipShape(Capsule())
            }
            .buttonStyle(.plain)
        } else {
            Link(destination: URL(string: url)!) {
                Text("✓ Mark eaten")
                    .font(.system(size: 11, weight: .bold, design: .rounded))
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                    .background(KittyTheme.accent)
                    .foregroundColor(.white)
                    .clipShape(Capsule())
            }
        }
    }
}
