package com.anishapaturi.kittybites.widgets

import android.content.Context
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import com.anishapaturi.kittybites.R

class W08WeeklyPlannerWidgetProvider : BaseKittyWidgetProvider() {
    override fun buildRemoteViews(
        context: Context,
        appWidgetId: Int,
        options: Bundle,
        data: WidgetSnapshotData
    ): RemoteViews {
        val rv = RemoteViews(context.packageName, R.layout.widget_w08_planner)
        rv.setOnClickPendingIntent(
            R.id.w08_root,
            WidgetDeepLinks.buildLaunchPendingIntent(context, "kittybites://planner?date=${data.currentDate}", 800 + appWidgetId)
        )

        if (data.authState != "ready" || data.weeklyPlannerDays.isEmpty()) {
            rv.setViewVisibility(R.id.w08_days_strip, View.GONE)
            rv.setViewVisibility(R.id.w08_large_details, View.GONE)
            rv.setViewVisibility(R.id.w08_empty, View.VISIBLE)
            rv.setTextViewText(
                R.id.w08_empty,
                if (data.authState == "ready") "No planner dates cached yet · Tap to open Planner"
                else "Sign in to view your 7-day meal planner ♡"
            )
            return rv
        }

        rv.setViewVisibility(R.id.w08_empty, View.GONE)
        rv.setViewVisibility(R.id.w08_days_strip, View.VISIBLE)

        val dayIds = listOf(
            Triple(R.id.w08_d0, R.id.w08_d0_dow, Pair(R.id.w08_d0_num, R.id.w08_d0_dots)),
            Triple(R.id.w08_d1, R.id.w08_d1_dow, Pair(R.id.w08_d1_num, R.id.w08_d1_dots)),
            Triple(R.id.w08_d2, R.id.w08_d2_dow, Pair(R.id.w08_d2_num, R.id.w08_d2_dots)),
            Triple(R.id.w08_d3, R.id.w08_d3_dow, Pair(R.id.w08_d3_num, R.id.w08_d3_dots)),
            Triple(R.id.w08_d4, R.id.w08_d4_dow, Pair(R.id.w08_d4_num, R.id.w08_d4_dots)),
            Triple(R.id.w08_d5, R.id.w08_d5_dow, Pair(R.id.w08_d5_num, R.id.w08_d5_dots)),
            Triple(R.id.w08_d6, R.id.w08_d6_dow, Pair(R.id.w08_d6_num, R.id.w08_d6_dots))
        )

        val slotsOrder = listOf("Breakfast", "Lunch", "Snack", "Dinner")
        dayIds.forEachIndexed { idx, (cellId, dowId, numDots) ->
            val day = data.weeklyPlannerDays.getOrNull(idx)
            if (day != null) {
                rv.setOnClickPendingIntent(
                    cellId,
                    WidgetDeepLinks.buildLaunchPendingIntent(context, day.deepLink, 810 + appWidgetId * 10 + idx)
                )
                rv.setInt(
                    cellId,
                    "setBackgroundResource",
                    if (day.isToday) R.drawable.widget_bg_strawberry else R.drawable.widget_card_inner
                )
                rv.setTextViewText(dowId, day.dayShort)
                rv.setTextViewText(numDots.first, day.dayNum)
                val symbols = slotsOrder.joinToString("") { s ->
                    when (day.slotStatuses[s]) {
                        "eaten" -> "♥"
                        "logged" -> "◐"
                        "planned" -> "●"
                        else -> "·"
                    }
                }
                rv.setTextViewText(numDots.second, symbols)
            }
        }

        val isLarge = minHeightDp(options) >= 210
        if (isLarge) {
            rv.setViewVisibility(R.id.w08_large_details, View.VISIBLE)
            val detailIds = listOf(R.id.w08_detail_0, R.id.w08_detail_1, R.id.w08_detail_2, R.id.w08_detail_3)
            detailIds.forEachIndexed { idx, viewId ->
                val day = data.weeklyPlannerDays.getOrNull(idx)
                if (day != null) {
                    val lunchOrFirst = day.slotSummaries["Lunch"]?.ifBlank { null }
                        ?: day.slotSummaries["Breakfast"]?.ifBlank { null }
                        ?: day.slotSummaries["Dinner"]?.ifBlank { null }
                        ?: "No meals planned"
                    val tag = if (day.isToday) "Today" else "${day.dayShort} ${day.dayNum}"
                    val modeTag = if (day.dayMode == "office") "💼" else "🏡"
                    rv.setTextViewText(viewId, "$tag $modeTag: $lunchOrFirst")
                    rv.setViewVisibility(viewId, View.VISIBLE)
                } else {
                    rv.setViewVisibility(viewId, View.GONE)
                }
            }
        } else {
            rv.setViewVisibility(R.id.w08_large_details, View.GONE)
        }
        return rv
    }
}
