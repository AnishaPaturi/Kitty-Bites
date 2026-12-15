package com.anishapaturi.kittybites.widgets

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent

object AllWidgetsUpdater {
    private val PROVIDERS = listOf(
        W01DailyNutritionWidgetProvider::class.java,
        W02ProteinTrackerWidgetProvider::class.java,
        W03MealChecklistWidgetProvider::class.java,
        W04QuickLogWidgetProvider::class.java,
        W05NextPlannedMealWidgetProvider::class.java,
        W06WeeklyHistoryWidgetProvider::class.java,
        W07KittyCompanionWidgetProvider::class.java,
        W08WeeklyPlannerWidgetProvider::class.java
    )

    fun refreshAll(context: Context) {
        val manager = AppWidgetManager.getInstance(context)
        for (cls in PROVIDERS) {
            val cn = ComponentName(context, cls)
            val ids = manager.getAppWidgetIds(cn)
            if (ids != null && ids.isNotEmpty()) {
                val intent = Intent(context, cls).apply {
                    action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
                    putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
                }
                context.sendBroadcast(intent)
            }
        }
    }
}
