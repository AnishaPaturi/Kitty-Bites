package com.anishapaturi.kittybites.widgets

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.os.Bundle
import android.widget.RemoteViews
import java.util.Locale

abstract class BaseKittyWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        val data = WidgetSnapshotRepository.readSnapshot(context)
        for (widgetId in appWidgetIds) {
            val options = appWidgetManager.getAppWidgetOptions(widgetId)
            val views = buildRemoteViews(context, widgetId, options, data)
            appWidgetManager.updateAppWidget(widgetId, views)
        }
    }

    override fun onAppWidgetOptionsChanged(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: Bundle
    ) {
        val data = WidgetSnapshotRepository.readSnapshot(context)
        val views = buildRemoteViews(context, appWidgetId, newOptions, data)
        appWidgetManager.updateAppWidget(appWidgetId, views)
    }

    protected abstract fun buildRemoteViews(
        context: Context,
        appWidgetId: Int,
        options: Bundle,
        data: WidgetSnapshotData
    ): RemoteViews

    protected fun minWidthDp(options: Bundle): Int =
        options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 200)

    protected fun minHeightDp(options: Bundle): Int =
        options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 120)

    protected fun fmtNum(v: Double?, unit: String): String {
        if (v == null) return "—"
        val numStr = if (v % 1.0 == 0.0) v.toInt().toString() else String.format(Locale.US, "%.1f", v)
        return "$numStr $unit"
    }
}
