import Foundation
import WidgetKit

struct WidgetSnapshotPayload: Codable {
    let schemaVersion: Int
    let generatedAt: String
    let currentDate: String
    let timezone: String?
    let lastSyncedAt: String?
    let accountIdHash: String
    let authState: String
    let preferredName: String
    let privacy: PrivacySettings
    let sync: SyncState
    let todayNutrition: TodayNutrition
    let todayMeals: [MealSlotState]
    let nextPlannedMeal: NextPlannedMealState
    let weeklyHistory: WeeklyHistoryState
    let weeklyPlanner: WeeklyPlannerState
    let kittyCompanion: CompanionState

    struct PrivacySettings: Codable {
        let hideNutrition: Bool
    }

    struct SyncState: Codable {
        let status: String
        let online: Bool
        let isStale: Bool
    }

    struct MacroGoals: Codable {
        let kcal: Double?
        let proteinG: Double?
        let carbsG: Double?
        let fatG: Double?
        let fibreG: Double?
    }

    struct ProgressPct: Codable {
        let kcalPct: Int?
        let proteinPct: Int?
    }

    struct RemainingAmounts: Codable {
        let kcal: Double?
        let proteinG: Double?
        let kcalExceededBy: Double
        let proteinExceededBy: Double
    }

    struct TodayNutrition: Codable {
        let hasLogs: Bool
        let entryCount: Int
        let overallCoverage: String
        let hasIncompleteNutrition: Bool
        let kcal: Double?
        let proteinG: Double?
        let carbsG: Double?
        let fatG: Double?
        let fibreG: Double?
        let goals: MacroGoals
        let progress: ProgressPct
        let remaining: RemainingAmounts
    }

    struct MealItemSummary: Codable {
        let name: String
        let quantity: Double
        let unit: String
        let grams: Double?
    }

    struct LoggedItemSummary: Codable {
        let name: String
        let quantity: Double
        let unit: String
        let grams: Double?
        let coverageStatus: String?
    }

    struct MealSlotState: Codable, Identifiable {
        var id: String { slot }
        let slot: String
        let status: String // none | planned | logged | eaten
        let dayMode: String
        let planId: String?
        let plannedCount: Int
        let loggedCount: Int
        let isNutritionallyComplete: Bool
        let plannedItems: [MealItemSummary]
        let loggedItems: [LoggedItemSummary]
        let deepLink: String
    }

    struct EstimatedNutrition: Codable {
        let kcal: Double?
        let proteinG: Double?
        let coverageStatus: String
    }

    struct NextPlannedMealState: Codable {
        let available: Bool
        let allCompleted: Bool
        let planId: String?
        let planVersion: Int?
        let slot: String?
        let dayMode: String?
        let items: [MealItemSummary]
        let summaryText: String
        let estimatedNutrition: EstimatedNutrition
        let openDeepLink: String
        let consumeDeepLink: String?
        let emptyMessage: String?
    }

    struct HistoryDay: Codable, Identifiable {
        var id: String { date }
        let date: String
        let dayShort: String
        let dateLabel: String
        let isToday: Bool
        let hasLogs: Bool
        let entryCount: Int
        let kcal: Double?
        let proteinG: Double?
        let coverage: String
    }

    struct HistoryAverages: Codable {
        let daysWithKcal: Int
        let daysWithProtein: Int
        let avgKcal: Int?
        let avgProteinG: Double?
    }

    struct WeeklyHistoryState: Codable {
        let days: [HistoryDay]
        let averages: HistoryAverages
    }

    struct PlannerSlotDot: Codable {
        let status: String
        let summary: String
    }

    struct PlannerDay: Codable, Identifiable {
        var id: String { date }
        let date: String
        let dayShort: String
        let dayNum: String
        let isToday: Bool
        let dayMode: String
        let deepLink: String
        let slots: [String: PlannerSlotDot]
    }

    struct WeeklyPlannerState: Codable {
        let days: [PlannerDay]
    }

    struct CompanionState: Codable {
        let message: String
        let subtitle: String
        let mood: String
        let targetDeepLink: String
    }
}

struct KittyWidgetEntry: TimelineEntry {
    let date: Date
    let snapshot: WidgetSnapshotPayload
    let isNewCalendarDay: Bool
    let isPreviewPlaceholder: Bool
}

enum WidgetSnapshotStore {
    static let appGroupId = "group.com.anishapaturi.kittybites"
    static let snapshotFilename = "kitty_widget_snapshot.json"
    static let pendingDeepLinkKey = "kitty_pending_deep_link"

    static func localDateString(from date: Date = Date()) -> String {
        let fmt = DateFormatter()
        fmt.calendar = Calendar(identifier: .gregorian)
        fmt.locale = Locale(identifier: "en_US_POSIX")
        fmt.timeZone = TimeZone.current
        fmt.dateFormat = "yyyy-MM-dd"
        return fmt.string(from: date)
    }

    static func loadSnapshot(for date: Date = Date()) -> (WidgetSnapshotPayload, Bool) {
        let today = localDateString(from: date)
        var rawData: Data?

        if let fileURL = FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: appGroupId)?
            .appendingPathComponent(snapshotFilename),
           let fileData = try? Data(contentsOf: fileURL) {
            rawData = fileData
        } else if let str = UserDefaults(suiteName: appGroupId)?.string(forKey: snapshotFilename) {
            rawData = str.data(using: .utf8)
        }

        guard let data = rawData,
              let decoded = try? JSONDecoder().decode(WidgetSnapshotPayload.self, from: data) else {
            return (neutralSignedOutSnapshot(today: today), false)
        }

        if decoded.authState == "signed_out" {
            return (neutralSignedOutSnapshot(today: today), false)
        }

        let isNewDay = !decoded.currentDate.isEmpty && decoded.currentDate != today
        if isNewDay {
            return (rolloverSafeSnapshot(from: decoded, today: today), true)
        }
        return (decoded, false)
    }

    static func rolloverSafeSnapshot(from old: WidgetSnapshotPayload, today: String) -> WidgetSnapshotPayload {
        let blankMeals = ["Breakfast", "Lunch", "Snack", "Dinner"].map { slot in
            WidgetSnapshotPayload.MealSlotState(
                slot: slot,
                status: "none",
                dayMode: "home",
                planId: nil,
                plannedCount: 0,
                loggedCount: 0,
                isNutritionallyComplete: false,
                plannedItems: [],
                loggedItems: [],
                deepLink: "kittybites://diary?meal=\(slot.lowercased())"
            )
        }
        return WidgetSnapshotPayload(
            schemaVersion: old.schemaVersion,
            generatedAt: old.generatedAt,
            currentDate: today,
            timezone: old.timezone,
            lastSyncedAt: old.lastSyncedAt,
            accountIdHash: old.accountIdHash,
            authState: old.authState,
            preferredName: old.preferredName,
            privacy: old.privacy,
            sync: WidgetSnapshotPayload.SyncState(status: old.sync.status, online: old.sync.online, isStale: true),
            todayNutrition: WidgetSnapshotPayload.TodayNutrition(
                hasLogs: false,
                entryCount: 0,
                overallCoverage: "none",
                hasIncompleteNutrition: false,
                kcal: nil,
                proteinG: nil,
                carbsG: nil,
                fatG: nil,
                fibreG: nil,
                goals: old.todayNutrition.goals,
                progress: WidgetSnapshotPayload.ProgressPct(kcalPct: nil, proteinPct: nil),
                remaining: WidgetSnapshotPayload.RemainingAmounts(
                    kcal: old.todayNutrition.goals.kcal,
                    proteinG: old.todayNutrition.goals.proteinG,
                    kcalExceededBy: 0,
                    proteinExceededBy: 0
                )
            ),
            todayMeals: blankMeals,
            nextPlannedMeal: WidgetSnapshotPayload.NextPlannedMealState(
                available: false,
                allCompleted: false,
                planId: nil,
                planVersion: nil,
                slot: nil,
                dayMode: nil,
                items: [],
                summaryText: "",
                estimatedNutrition: WidgetSnapshotPayload.EstimatedNutrition(kcal: nil, proteinG: nil, coverageStatus: "none"),
                openDeepLink: "kittybites://planner?date=\(today)",
                consumeDeepLink: nil,
                emptyMessage: "Open Kitty Bites to refresh today's plan ♡"
            ),
            weeklyHistory: old.weeklyHistory,
            weeklyPlanner: old.weeklyPlanner,
            kittyCompanion: WidgetSnapshotPayload.CompanionState(
                message: "Good morning! Your food journal is ready ♡",
                subtitle: "Tap to refresh today's summary",
                mood: "ready",
                targetDeepLink: "kittybites://home"
            )
        )
    }

    static func neutralSignedOutSnapshot(today: String = localDateString()) -> WidgetSnapshotPayload {
        let blankMeals = ["Breakfast", "Lunch", "Snack", "Dinner"].map { slot in
            WidgetSnapshotPayload.MealSlotState(
                slot: slot, status: "none", dayMode: "home", planId: nil,
                plannedCount: 0, loggedCount: 0, isNutritionallyComplete: false,
                plannedItems: [], loggedItems: [], deepLink: "kittybites://home"
            )
        }
        return WidgetSnapshotPayload(
            schemaVersion: 1,
            generatedAt: "",
            currentDate: today,
            timezone: TimeZone.current.identifier,
            lastSyncedAt: nil,
            accountIdHash: "signed_out",
            authState: "signed_out",
            preferredName: "",
            privacy: WidgetSnapshotPayload.PrivacySettings(hideNutrition: false),
            sync: WidgetSnapshotPayload.SyncState(status: "signed_out", online: true, isStale: false),
            todayNutrition: WidgetSnapshotPayload.TodayNutrition(
                hasLogs: false, entryCount: 0, overallCoverage: "none", hasIncompleteNutrition: false,
                kcal: nil, proteinG: nil, carbsG: nil, fatG: nil, fibreG: nil,
                goals: WidgetSnapshotPayload.MacroGoals(kcal: nil, proteinG: nil, carbsG: nil, fatG: nil, fibreG: nil),
                progress: WidgetSnapshotPayload.ProgressPct(kcalPct: nil, proteinPct: nil),
                remaining: WidgetSnapshotPayload.RemainingAmounts(kcal: nil, proteinG: nil, kcalExceededBy: 0, proteinExceededBy: 0)
            ),
            todayMeals: blankMeals,
            nextPlannedMeal: WidgetSnapshotPayload.NextPlannedMealState(
                available: false, allCompleted: false, planId: nil, planVersion: nil,
                slot: nil, dayMode: nil, items: [], summaryText: "",
                estimatedNutrition: WidgetSnapshotPayload.EstimatedNutrition(kcal: nil, proteinG: nil, coverageStatus: "none"),
                openDeepLink: "kittybites://home", consumeDeepLink: nil,
                emptyMessage: "Sign in to Kitty Bites to see your meals ♡"
            ),
            weeklyHistory: WidgetSnapshotPayload.WeeklyHistoryState(
                days: [],
                averages: WidgetSnapshotPayload.HistoryAverages(daysWithKcal: 0, daysWithProtein: 0, avgKcal: nil, avgProteinG: nil)
            ),
            weeklyPlanner: WidgetSnapshotPayload.WeeklyPlannerState(days: []),
            kittyCompanion: WidgetSnapshotPayload.CompanionState(
                message: "Sign in to view your food journal & plans ♡",
                subtitle: "Your pastel diary is waiting",
                mood: "gentle",
                targetDeepLink: "kittybites://home"
            )
        )
    }

    static func galleryPreviewSnapshot() -> WidgetSnapshotPayload {
        let today = localDateString()
        let cal = Calendar(identifier: .gregorian)
        let now = Date()
        let dayFmt = DateFormatter()
        dayFmt.dateFormat = "EEE"

        let sampleMeals: [WidgetSnapshotPayload.MealSlotState] = [
            .init(slot: "Breakfast", status: "eaten", dayMode: "home", planId: "p1", plannedCount: 1, loggedCount: 1, isNutritionallyComplete: true,
                  plannedItems: [.init(name: "Pesarattu", quantity: 2, unit: "piece", grams: 190)],
                  loggedItems: [.init(name: "Pesarattu", quantity: 2, unit: "piece", grams: 190, coverageStatus: "complete")],
                  deepLink: "kittybites://diary?meal=breakfast"),
            .init(slot: "Lunch", status: "planned", dayMode: "office", planId: "p2", plannedCount: 2, loggedCount: 0, isNutritionallyComplete: false,
                  plannedItems: [.init(name: "Brown rice", quantity: 1, unit: "bowl", grams: 180), .init(name: "Rajma", quantity: 1, unit: "bowl", grams: 160)],
                  loggedItems: [],
                  deepLink: "kittybites://diary?meal=lunch"),
            .init(slot: "Snack", status: "none", dayMode: "home", planId: nil, plannedCount: 0, loggedCount: 0, isNutritionallyComplete: false,
                  plannedItems: [], loggedItems: [], deepLink: "kittybites://diary?meal=snack"),
            .init(slot: "Dinner", status: "planned", dayMode: "home", planId: "p4", plannedCount: 1, loggedCount: 0, isNutritionallyComplete: false,
                  plannedItems: [.init(name: "Red bobbarlu curry", quantity: 1, unit: "bowl", grams: 160)],
                  loggedItems: [], deepLink: "kittybites://diary?meal=dinner")
        ]

        let historyDays: [WidgetSnapshotPayload.HistoryDay] = (0..<7).map { offset in
            let d = cal.date(byAdding: .day, value: offset - 6, to: now) ?? now
            let ds = localDateString(from: d)
            return .init(
                date: ds,
                dayShort: dayFmt.string(from: d),
                dateLabel: String(ds.dropFirst(5)),
                isToday: offset == 6,
                hasLogs: offset != 2,
                entryCount: offset == 2 ? 0 : 3,
                kcal: offset == 2 ? nil : Double(1350 + offset * 70),
                proteinG: offset == 2 ? nil : Double(42 + offset * 4),
                coverage: offset == 2 ? "none" : "complete"
            )
        }

        let plannerDays: [WidgetSnapshotPayload.PlannerDay] = (0..<7).map { offset in
            let d = cal.date(byAdding: .day, value: offset, to: now) ?? now
            let ds = localDateString(from: d)
            let dayNum = String(cal.component(.day, from: d))
            return .init(
                date: ds,
                dayShort: dayFmt.string(from: d),
                dayNum: dayNum,
                isToday: offset == 0,
                dayMode: offset < 5 ? "office" : "home",
                deepLink: "kittybites://planner?date=\(ds)",
                slots: [
                    "Breakfast": .init(status: offset == 0 ? "eaten" : "planned", summary: "Pesarattu"),
                    "Lunch": .init(status: "planned", summary: "Brown rice + Rajma"),
                    "Snack": .init(status: "planned", summary: "Sprouts"),
                    "Dinner": .init(status: "planned", summary: "Red bobbarlu")
                ]
            )
        }

        return WidgetSnapshotPayload(
            schemaVersion: 1,
            generatedAt: "",
            currentDate: today,
            timezone: TimeZone.current.identifier,
            lastSyncedAt: nil,
            accountIdHash: "preview",
            authState: "ready",
            preferredName: "Anisha",
            privacy: WidgetSnapshotPayload.PrivacySettings(hideNutrition: false),
            sync: WidgetSnapshotPayload.SyncState(status: "synced", online: true, isStale: false),
            todayNutrition: WidgetSnapshotPayload.TodayNutrition(
                hasLogs: true, entryCount: 2, overallCoverage: "complete", hasIncompleteNutrition: false,
                kcal: 860, proteinG: 38, carbsG: 112, fatG: 24, fibreG: 16,
                goals: WidgetSnapshotPayload.MacroGoals(kcal: 1800, proteinG: 65, carbsG: nil, fatG: nil, fibreG: nil),
                progress: WidgetSnapshotPayload.ProgressPct(kcalPct: 48, proteinPct: 58),
                remaining: WidgetSnapshotPayload.RemainingAmounts(kcal: 940, proteinG: 27, kcalExceededBy: 0, proteinExceededBy: 0)
            ),
            todayMeals: sampleMeals,
            nextPlannedMeal: WidgetSnapshotPayload.NextPlannedMealState(
                available: true, allCompleted: false, planId: "p2", planVersion: 1,
                slot: "Lunch", dayMode: "office",
                items: [.init(name: "Brown rice", quantity: 1, unit: "bowl", grams: 180), .init(name: "Rajma", quantity: 1, unit: "bowl", grams: 160)],
                summaryText: "Brown rice + Rajma",
                estimatedNutrition: WidgetSnapshotPayload.EstimatedNutrition(kcal: 490, proteinG: 19, coverageStatus: "estimated"),
                openDeepLink: "kittybites://planner?date=\(today)&slot=lunch",
                consumeDeepLink: "kittybites://planner?date=\(today)&slot=lunch&consumePlanId=p2",
                emptyMessage: nil
            ),
            weeklyHistory: WidgetSnapshotPayload.WeeklyHistoryState(
                days: historyDays,
                averages: WidgetSnapshotPayload.HistoryAverages(daysWithKcal: 6, daysWithProtein: 6, avgKcal: 1560, avgProteinG: 54)
            ),
            weeklyPlanner: WidgetSnapshotPayload.WeeklyPlannerState(days: plannerDays),
            kittyCompanion: WidgetSnapshotPayload.CompanionState(
                message: "Your next planned lunch is ready to view ♡",
                subtitle: "Brown rice + Rajma",
                mood: "planner",
                targetDeepLink: "kittybites://planner"
            )
        )
    }
}

struct KittyTimelineProvider: TimelineProvider {
    func placeholder(in context: Context) -> KittyWidgetEntry {
        KittyWidgetEntry(date: Date(), snapshot: WidgetSnapshotStore.galleryPreviewSnapshot(), isNewCalendarDay: false, isPreviewPlaceholder: true)
    }

    func getSnapshot(in context: Context, completion: @escaping (KittyWidgetEntry) -> Void) {
        if context.isPreview {
            completion(KittyWidgetEntry(date: Date(), snapshot: WidgetSnapshotStore.galleryPreviewSnapshot(), isNewCalendarDay: false, isPreviewPlaceholder: true))
            return
        }
        let (snap, isNewDay) = WidgetSnapshotStore.loadSnapshot()
        completion(KittyWidgetEntry(date: Date(), snapshot: snap, isNewCalendarDay: isNewDay, isPreviewPlaceholder: false))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<KittyWidgetEntry>) -> Void) {
        let now = Date()
        let (snap, isNewDay) = WidgetSnapshotStore.loadSnapshot(for: now)
        let entry = KittyWidgetEntry(date: now, snapshot: snap, isNewCalendarDay: isNewDay, isPreviewPlaceholder: false)

        // Schedule next refresh at the earlier of +30 min or local midnight rollover
        let cal = Calendar.current
        let nextMidnight = cal.nextDate(after: now, matching: DateComponents(hour: 0, minute: 0, second: 5), matchingPolicy: .nextTime) ?? now.addingTimeInterval(3600)
        let thirtyMins = now.addingTimeInterval(1800)
        let nextRefresh = min(nextMidnight, thirtyMins)
        completion(Timeline(entries: [entry], policy: .after(nextRefresh)))
    }
}
