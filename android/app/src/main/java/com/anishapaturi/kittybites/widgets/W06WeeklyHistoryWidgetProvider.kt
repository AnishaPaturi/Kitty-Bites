package com.anishapaturi.kittybites.widgets

import android.content.Context
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import com.anishapaturi.kittybites.R

class W06WeeklyHistoryWidgetProvider : BaseKittyWidgetProvider() {
    override fun buildRemoteViews(
        context: Context,
        appWidgetId: Int,
        options: Bundle,
        data: WidgetSnapshotData
    ): RemoteViews {
        val rv = RemoteViews(context.packageName, R.layout.widget_w06_history)
        rv.setOnClickPendingIntent(
            R.id.w06_root,
            WidgetDeepLinks.buildLaunchPendingIntent(context, "kittybites://history", 600 + appWidgetId)
        )

        val isLarge = minHeightDp(options) >= 210

        if (data.authState != "ready" || data.hideNutrition) {
            rv.setViewVisibility(R.id.w06_charts, View.GONE)
            rv.setViewVisibility(R.id.w06_empty, View.VISIBLE)
            rv.setTextViewText(
                R.id.w06_empty,
                if (data.hideNutrition) "Nutrition hidden on home screen (privacy mode)."
                else "Sign in to view your 7-day nutrition history ♡"
            )
            rv.setTextViewText(R.id.w06_avg_badge, if (data.hideNutrition) "Private" else "Sign in")
            return rv
        }

        rv.setViewVisibility(R.id.w06_empty, View.GONE)
        rv.setViewVisibility(R.id.w06_charts, View.VISIBLE)

        val avgBadge = buildString {
            if (data.avgProteinG != null) {
                append("Avg ${data.avgProteinG.toInt()}g P")
            } else {
                append("No logs")
            }
            if (isLarge && data.avgKcal != null) {
                append(" · ${data.avgKcal} kcal")
            }
        }
        rv.setTextViewText(R.id.w06_avg_badge, avgBadge)

        val proteinBmp = WidgetCharts.renderWeeklyBarChart(
            context = context,
            days = data.weeklyHistory,
            useCalories = false,
            goalValue = data.proteinGoal
        )
        rv.setImageViewBitmap(R.id.w06_protein_chart, proteinBmp)

        if (isLarge) {
            rv.setViewVisibility(R.id.w06_kcal_section, View.VISIBLE)
            val kcalBmp = WidgetCharts.renderWeeklyBarChart(
                context = context,
                days = data.weeklyHistory,
                useCalories = true,
                goalValue = data.kcalGoal
            )
            rv.setImageViewBitmap(R.id.w06_kcal_chart, kcalBmp)
        } else {
            rv.setViewVisibility(R.id.w06_kcal_section, View.GONE)
        }
        return rv
    }
}
