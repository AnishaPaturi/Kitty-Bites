package com.anishapaturi.kittybites.widgets

import android.content.Context
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import com.anishapaturi.kittybites.R

class W02ProteinTrackerWidgetProvider : BaseKittyWidgetProvider() {
    override fun buildRemoteViews(
        context: Context,
        appWidgetId: Int,
        options: Bundle,
        data: WidgetSnapshotData
    ): RemoteViews {
        val rv = RemoteViews(context.packageName, R.layout.widget_w02_protein)
        rv.setOnClickPendingIntent(
            R.id.w02_root,
            WidgetDeepLinks.buildLaunchPendingIntent(context, "kittybites://nutrition", 200 + appWidgetId)
        )
        rv.setOnClickPendingIntent(
            R.id.w02_diary_btn,
            WidgetDeepLinks.buildLaunchPendingIntent(context, "kittybites://diary", 250 + appWidgetId)
        )

        val isMedium = minWidthDp(options) >= 210
        rv.setViewVisibility(R.id.w02_diary_btn, if (isMedium) View.VISIBLE else View.GONE)

        if (data.authState != "ready") {
            rv.setImageViewBitmap(R.id.w02_ring_img, WidgetCharts.renderProteinRing(context, null, null))
            rv.setTextViewText(R.id.w02_headline, "Sign in ♡")
            rv.setTextViewText(R.id.w02_subtext, "Open Kitty Bites to track protein")
            return rv
        }

        if (data.hideNutrition) {
            rv.setImageViewBitmap(R.id.w02_ring_img, WidgetCharts.renderProteinRing(context, null, null))
            rv.setTextViewText(R.id.w02_headline, "Hidden")
            rv.setTextViewText(R.id.w02_subtext, "Privacy mode enabled in Preferences")
            return rv
        }

        val ringBmp = WidgetCharts.renderProteinRing(context, data.proteinG, data.proteinGoal)
        rv.setImageViewBitmap(R.id.w02_ring_img, ringBmp)

        val headline = if (data.hasLogs && data.proteinG != null) {
            fmtNum(data.proteinG, "g") + " logged"
        } else {
            "No protein logged"
        }
        rv.setTextViewText(R.id.w02_headline, headline)

        val subtext = when {
            data.proteinGoal == null -> "No protein goal configured"
            data.proteinG == null -> "Goal: ${fmtNum(data.proteinGoal, "g")}"
            data.proteinExceededBy > 0 -> "Goal ${fmtNum(data.proteinGoal, "g")} reached (+${fmtNum(data.proteinExceededBy, "g")}) ♡"
            else -> "${fmtNum(data.proteinRemaining, "g")} left of ${fmtNum(data.proteinGoal, "g")}"
        }
        rv.setTextViewText(R.id.w02_subtext, subtext)
        return rv
    }
}
