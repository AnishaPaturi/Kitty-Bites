import WidgetKit
import SwiftUI

@main
struct KittyBitesWidgetsBundle: WidgetBundle {
    var body: some Widget {
        W01DailyNutritionWidget()
        W02ProteinTrackerWidget()
        W03MealChecklistWidget()
        W04QuickLogWidget()
        W05NextPlannedMealWidget()
        W06WeeklyHistoryWidget()
        W07KittyCompanionWidget()
        W08WeeklyPlannerWidget()
    }
}
