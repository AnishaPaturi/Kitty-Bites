import AppIntents
import Foundation
import SwiftUI

@available(iOS 17.0, *)
struct KittyOpenRouteIntent: AppIntent {
    static var title: LocalizedStringResource = "Open Kitty Bites Screen"
    static var openAppWhenRun: Bool = true

    @Parameter(title: "Route URL")
    var routeUrl: String

    init() {
        self.routeUrl = "kittybites://home"
    }

    init(routeUrl: String) {
        self.routeUrl = routeUrl
    }

    func perform() async throws -> some IntentResult {
        let defaults = UserDefaults(suiteName: WidgetSnapshotStore.appGroupId) ?? UserDefaults.standard
        defaults.set(routeUrl, forKey: WidgetSnapshotStore.pendingDeepLinkKey)
        return .result()
    }
}

@available(iOS 17.0, *)
struct KittyMarkMealEatenIntent: AppIntent {
    static var title: LocalizedStringResource = "Confirm Planned Meal Eaten"
    static var openAppWhenRun: Bool = true

    @Parameter(title: "Consume Route URL")
    var consumeUrl: String

    init() {
        self.consumeUrl = "kittybites://planner"
    }

    init(consumeUrl: String) {
        self.consumeUrl = consumeUrl
    }

    func perform() async throws -> some IntentResult {
        let defaults = UserDefaults(suiteName: WidgetSnapshotStore.appGroupId) ?? UserDefaults.standard
        defaults.set(consumeUrl, forKey: WidgetSnapshotStore.pendingDeepLinkKey)
        return .result()
    }
}
