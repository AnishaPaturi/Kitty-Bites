package com.anishapaturi.kittybites.widgets

import android.content.Context
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import com.anishapaturi.kittybites.R

class W03MealChecklistWidgetProvider : BaseKittyWidgetProvider() {
    override fun buildRemoteViews(
        context: Context,
        appWidgetId: Int,
        options: Bundle,
        data: WidgetSnapshotData
    ): RemoteViews {
        val rv = RemoteViews(context.packageName, R.layout.widget_w03_checklist)
        rv.setOnClickPendingIntent(
            R.id.w03_root,
            WidgetDeepLinks.buildLaunchPendingIntent(context, "kittybites://diary", 300 + appWidgetId)
        )
        rv.setTextViewText(
            R.id.w03_date_badge,
            if (data.authState == "ready") data.currentDate else "Sign in"
        )

        val isCompact = minWidthDp(options) < 180
        val isLarge = minHeightDp(options) >= 210

        val rowConfigs = listOf(
            Triple(R.id.w03_row_b, R.id.w03_b_icon, Pair(R.id.w03_b_title, R.id.w03_b_detail)),
            Triple(R.id.w03_row_l, R.id.w03_l_icon, Pair(R.id.w03_l_title, R.id.w03_l_detail)),
            Triple(R.id.w03_row_s, R.id.w03_s_icon, Pair(R.id.w03_s_title, R.id.w03_s_detail)),
            Triple(R.id.w03_row_d, R.id.w03_d_icon, Pair(R.id.w03_d_title, R.id.w03_d_detail))
        )

        rowConfigs.forEachIndexed { idx, (rowId, iconId, textPair) ->
            val meal = data.todayMeals.getOrNull(idx)
            val slotName = meal?.slot ?: listOf("Breakfast", "Lunch", "Snack", "Dinner")[idx]
            val link = if (data.authState == "ready") (meal?.deepLink ?: "kittybites://diary") else "kittybites://home"

            rv.setOnClickPendingIntent(
                rowId,
                WidgetDeepLinks.buildLaunchPendingIntent(context, link, 310 + appWidgetId * 10 + idx)
            )

            val icon = when (meal?.status) {
                "eaten" -> "♥"
                "logged" -> "●"
                "planned" -> "◔"
                else -> "○"
            }
            rv.setTextViewText(iconId, icon)
            rv.setTextViewText(textPair.first, slotName)

            if (isCompact || data.authState != "ready") {
                val compactHint = when {
                    data.authState != "ready" -> "Sign in"
                    meal?.status == "eaten" -> "Eaten"
                    meal?.status == "logged" -> "${meal.loggedCount} logged"
                    meal?.status == "planned" -> "Planned"
                    else -> "None"
                }
                rv.setViewVisibility(textPair.second, if (isCompact) View.GONE else View.VISIBLE)
                if (!isCompact) rv.setTextViewText(textPair.second, compactHint)
            } else {
                rv.setViewVisibility(textPair.second, View.VISIBLE)
                val detail = when (meal?.status) {
                    "eaten" -> {
                        val txt = if (isLarge && meal.loggedItemsDetail.isNotBlank()) meal.loggedItemsDetail else meal.loggedSummary.ifBlank { meal.plannedSummary }
                        val note = if (meal.isNutritionallyComplete) "" else " (partial)"
                        "Eaten$note: $txt"
                    }
                    "logged" -> {
                        val txt = if (isLarge && meal.loggedItemsDetail.isNotBlank()) meal.loggedItemsDetail else meal.loggedSummary
                        val note = if (meal.isNutritionallyComplete) "" else " (unverified nutrition)"
                        "Logged: $txt$note"
                    }
                    "planned" -> {
                        val txt = if (isLarge && meal.plannedItemsDetail.isNotBlank()) meal.plannedItemsDetail else meal.plannedSummary
                        "Planned: $txt"
                    }
                    else -> "No meal recorded"
                }
                rv.setTextViewText(textPair.second, detail)
            }
        }
        return rv
    }
}
