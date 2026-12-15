package com.anishapaturi.kittybites

import com.anishapaturi.kittybites.widgets.AllWidgetsUpdater
import com.anishapaturi.kittybites.widgets.WidgetRefreshWorker
import com.anishapaturi.kittybites.widgets.WidgetSnapshotRepository
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "KittyWidgets")
class KittyWidgetsPlugin : Plugin() {

    @PluginMethod
    fun saveSnapshot(call: PluginCall) {
        val json = call.getString("json")
        if (json.isNullOrBlank()) {
            call.reject("Missing snapshot JSON")
            return
        }
        WidgetSnapshotRepository.saveSnapshotJsonAtomic(context, json)
        AllWidgetsUpdater.refreshAll(context)
        WidgetRefreshWorker.schedule(context)
        call.resolve(JSObject().put("ok", true).put("platform", "android"))
    }

    @PluginMethod
    fun clearSnapshot(call: PluginCall) {
        val signedOutJson = call.getString("json")
        WidgetSnapshotRepository.clearSnapshot(context, signedOutJson)
        AllWidgetsUpdater.refreshAll(context)
        call.resolve(JSObject().put("ok", true).put("platform", "android"))
    }

    @PluginMethod
    fun refreshAllWidgets(call: PluginCall) {
        AllWidgetsUpdater.refreshAll(context)
        call.resolve(JSObject().put("ok", true))
    }

    @PluginMethod
    fun consumePendingDeepLink(call: PluginCall) {
        val url = WidgetSnapshotRepository.consumePendingDeepLink(context)
        val res = JSObject()
        if (url != null) {
            res.put("url", url)
        }
        call.resolve(res)
    }
}
