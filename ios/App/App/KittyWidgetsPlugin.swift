import Foundation
import Capacitor
import WidgetKit

@objc(KittyWidgetsPlugin)
public class KittyWidgetsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "KittyWidgetsPlugin"
    public let jsName = "KittyWidgets"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "saveSnapshot", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearSnapshot", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "refreshAllWidgets", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "consumePendingDeepLink", returnType: CAPPluginReturnPromise)
    ]

    static let appGroupId = "group.com.anishapaturi.kittybites"
    static let snapshotFilename = "kitty_widget_snapshot.json"
    static let pendingDeepLinkKey = "kitty_pending_deep_link"

    private func sharedSnapshotURL() -> URL? {
        FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: Self.appGroupId)?
            .appendingPathComponent(Self.snapshotFilename)
    }

    @objc func saveSnapshot(_ call: CAPPluginCall) {
        guard let json = call.getString("json"), !json.isEmpty else {
            call.reject("Missing snapshot JSON")
            return
        }
        guard let data = json.data(using: .utf8) else {
            call.reject("Invalid UTF-8 snapshot JSON")
            return
        }

        if let fileURL = sharedSnapshotURL() {
            do {
                try data.write(to: fileURL, options: [.atomic])
            } catch {
                call.reject("Failed to write App Group snapshot: \(error.localizedDescription)")
                return
            }
        }
        if let defaults = UserDefaults(suiteName: Self.appGroupId) {
            defaults.set(json, forKey: Self.snapshotFilename)
            defaults.synchronize()
        }

        if #available(iOS 14.0, *) {
            WidgetCenter.shared.reloadAllTimelines()
        }
        call.resolve(["ok": true, "platform": "ios"])
    }

    @objc func clearSnapshot(_ call: CAPPluginCall) {
        let signedOutJson = call.getString("json") ?? ""
        if let fileURL = sharedSnapshotURL() {
            if signedOutJson.isEmpty {
                try? FileManager.default.removeItem(at: fileURL)
            } else if let data = signedOutJson.data(using: .utf8) {
                try? data.write(to: fileURL, options: [.atomic])
            }
        }
        if let defaults = UserDefaults(suiteName: Self.appGroupId) {
            if signedOutJson.isEmpty {
                defaults.removeObject(forKey: Self.snapshotFilename)
            } else {
                defaults.set(signedOutJson, forKey: Self.snapshotFilename)
            }
            defaults.removeObject(forKey: Self.pendingDeepLinkKey)
            defaults.synchronize()
        }

        if #available(iOS 14.0, *) {
            WidgetCenter.shared.reloadAllTimelines()
        }
        call.resolve(["ok": true, "platform": "ios"])
    }

    @objc func refreshAllWidgets(_ call: CAPPluginCall) {
        if #available(iOS 14.0, *) {
            WidgetCenter.shared.reloadAllTimelines()
        }
        call.resolve(["ok": true])
    }

    @objc func consumePendingDeepLink(_ call: CAPPluginCall) {
        let url = Self.consumeStoredDeepLink()
        if let url = url {
            call.resolve(["url": url])
        } else {
            call.resolve([:])
        }
    }

    static func storePendingDeepLink(_ urlString: String) {
        let defaults = UserDefaults(suiteName: appGroupId) ?? UserDefaults.standard
        defaults.set(urlString, forKey: pendingDeepLinkKey)
    }

    static func consumeStoredDeepLink() -> String? {
        let defaults = UserDefaults(suiteName: appGroupId) ?? UserDefaults.standard
        let url = defaults.string(forKey: pendingDeepLinkKey)
        if url != nil {
            defaults.removeObject(forKey: pendingDeepLinkKey)
        }
        return url
    }
}
