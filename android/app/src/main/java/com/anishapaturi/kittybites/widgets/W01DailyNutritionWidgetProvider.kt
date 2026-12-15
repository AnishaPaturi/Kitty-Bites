package com.anishapaturi.kittybites.widgets

import android.content.Context
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import com.anishapaturi.kittybites.R
import kotlin.math.min

class W01DailyNutritionWidgetProvider : BaseKittyWidgetProvider() {
    override fun buildRemoteViews(
        context: Context,
        appWidgetId: Int,
        options: Bundle,
        data: WidgetSnapshotData
    ): RemoteViews {
        val rv = RemoteViews(context.packageName, R.layout.widget_w01_daily)
        rv.setOnClickPendingIntent(
            R.id.w01_root,
            WidgetDeepLinks.buildLaunchPendingIntent(context, "kittybites://nutrition", 100 + appWidgetId)
        )

        val wDp = minWidthDp(options)
        val hDp = minHeightDp(options)
        val isMediumOrLarger = wDp >= 220 || hDp >= 160
        val isLarge = hDp >= 210

        val badgeText = when {
            data.authState == "signed_out" -> "Sign in"
            data.authState == "onboarding_incomplete" -> "Setup"
            data.isNewCalendarDay -> "New day"
            data.isStale -> "Offline"
            data.hasIncompleteNutrition -> "Partial"
            else -> "Synced ♡"
        }
        rv.setTextViewText(R.id.w01_status_badge, badgeText)

        if (data.authState != "ready" || data.hideNutrition) {
            rv.setViewVisibility(R.id.w01_content, View.GONE)
            rv.setViewVisibility(R.id.w01_empty_msg, View.VISIBLE)
            val msg = when {
                data.authState == "signed_out" -> "Sign in to Kitty Bites to view today's nutrition ♡"
                data.authState == "onboarding_incomplete" -> "Finish kitchen setup to start tracking ♡"
                else -> "Nutrition hidden on home screen (privacy mode)."
            }
            rv.setTextViewText(R.id.w01_empty_msg, msg)
            rv.setTextViewText(R.id.w01_footer, "Tap to open Kitty Bites")
            return rv
        }

        rv.setViewVisibility(R.id.w01_empty_msg, View.GONE)
        rv.setViewVisibility(R.id.w01_content, View.VISIBLE)

        rv.setTextViewText(R.id.w01_kcal_val, if (data.hasLogs) fmtNum(data.kcal, "kcal") else "—")
        rv.setTextViewText(R.id.w01_protein_val, if (data.hasLogs) fmtNum(data.proteinG, "g") else "—")

        if (data.kcalPct != null) {
            rv.setViewVisibility(R.id.w01_kcal_prog, View.VISIBLE)
            rv.setProgressBar(R.id.w01_kcal_prog, 100, min(100, data.kcalPct), false)
        } else {
            rv.setViewVisibility(R.id.w01_kcal_prog, View.GONE)
        }

        if (data.proteinPct != null) {
            rv.setViewVisibility(R.id.w01_protein_prog, View.VISIBLE)
            rv.setProgressBar(R.id.w01_protein_prog, 100, min(100, data.proteinPct), false)
        } else {
            rv.setViewVisibility(R.id.w01_protein_prog, View.GONE)
        }

        if (isMediumOrLarger) {
            rv.setViewVisibility(R.id.w01_macros_row, View.VISIBLE)
            rv.setTextViewText(R.id.w01_carbs_val, if (data.hasLogs) fmtNum(data.carbsG, "g") else "—")
            rv.setTextViewText(R.id.w01_fat_val, if (data.hasLogs) fmtNum(data.fatG, "g") else "—")
            rv.setTextViewText(R.id.w01_fibre_val, if (data.hasLogs) fmtNum(data.fibreG, "g") else "—")
        } else {
            rv.setViewVisibility(R.id.w01_macros_row, View.GONE)
        }

        if (isLarge) {
            rv.setViewVisibility(R.id.w01_large_section, View.VISIBLE)
            rv.setTextViewText(
                R.id.w01_entries_summary,
                "${data.entryCount} food ${if (data.entryCount == 1) "entry" else "entries"} · ${data.currentDate}"
            )
            val mealBits = data.todayMeals.joinToString(" · ") { m ->
                val tag = when (m.status) {
                    "eaten" -> "✓"
                    "logged" -> "${m.loggedCount}"
                    "planned" -> "plan"
                    else -> "—"
                }
                "${m.slot.take(1)}:$tag"
            }
            rv.setTextViewText(R.id.w01_meals_summary, mealBits)
        } else {
            rv.setViewVisibility(R.id.w01_large_section, View.GONE)
        }

        val footer = when {
            !data.hasLogs -> "No meals logged today yet · Tap to log"
            data.hasIncompleteNutrition -> "Partial data (unknown nutrients stay —) · ${data.currentDate}"
            data.isStale -> "Cached (${data.currentDate}) · Tap to sync"
            else -> "Updated · ${data.currentDate}"
        }
        rv.setTextViewText(R.id.w01_footer, footer)
        return rv
    }
}
