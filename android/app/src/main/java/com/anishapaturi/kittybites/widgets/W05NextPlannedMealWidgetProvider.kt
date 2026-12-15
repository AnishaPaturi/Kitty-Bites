package com.anishapaturi.kittybites.widgets

import android.content.Context
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import com.anishapaturi.kittybites.R
import java.util.Locale

class W05NextPlannedMealWidgetProvider : BaseKittyWidgetProvider() {
    override fun buildRemoteViews(
        context: Context,
        appWidgetId: Int,
        options: Bundle,
        data: WidgetSnapshotData
    ): RemoteViews {
        val rv = RemoteViews(context.packageName, R.layout.widget_w05_nextmeal)
        val nm = data.nextPlannedMeal

        rv.setOnClickPendingIntent(
            R.id.w05_root,
            WidgetDeepLinks.buildLaunchPendingIntent(context, nm.openDeepLink, 500 + appWidgetId)
        )
        rv.setOnClickPendingIntent(
            R.id.w05_open_btn,
            WidgetDeepLinks.buildLaunchPendingIntent(context, nm.openDeepLink, 520 + appWidgetId)
        )

        if (data.authState != "ready" || !nm.available) {
            rv.setTextViewText(R.id.w05_eyebrow, "NEXT PLANNED MEAL ♡")
            rv.setViewVisibility(R.id.w05_mode_badge, View.GONE)
            rv.setTextViewText(
                R.id.w05_title,
                if (nm.allCompleted) "All caught up ♡" else "Nothing planned yet"
            )
            rv.setTextViewText(R.id.w05_details, nm.emptyMessage)
            rv.setTextViewText(R.id.w05_open_btn, if (data.authState == "ready") "Open Planner" else "Sign in")
            rv.setViewVisibility(R.id.w05_eat_btn, View.GONE)
            return rv
        }

        rv.setTextViewText(R.id.w05_eyebrow, "NEXT · ${nm.slot?.uppercase(Locale.US) ?: "MEAL"} ♡")
        rv.setViewVisibility(R.id.w05_mode_badge, View.VISIBLE)
        rv.setTextViewText(R.id.w05_mode_badge, if (nm.dayMode == "office") "Office 💼" else "Home 🏡")
        rv.setTextViewText(R.id.w05_title, nm.summaryText.ifBlank { "Planned ${nm.slot}" })

        val nutPart = buildString {
            if (!data.hideNutrition && (nm.kcal != null || nm.proteinG != null)) {
                append(" · ")
                if (nm.kcal != null) append("${nm.kcal.toInt()} kcal")
                if (nm.kcal != null && nm.proteinG != null) append(" · ")
                if (nm.proteinG != null) append("${nm.proteinG.toInt()}g protein")
            }
        }
        rv.setTextViewText(R.id.w05_details, "${nm.quantitiesText}$nutPart")
        rv.setTextViewText(R.id.w05_open_btn, "Open meal")

        val consumeLink = nm.consumeDeepLink
        if (!consumeLink.isNullOrBlank()) {
            rv.setViewVisibility(R.id.w05_eat_btn, View.VISIBLE)
            rv.setOnClickPendingIntent(
                R.id.w05_eat_btn,
                WidgetDeepLinks.buildLaunchPendingIntent(context, consumeLink, 550 + appWidgetId)
            )
        } else {
            rv.setViewVisibility(R.id.w05_eat_btn, View.GONE)
        }
        return rv
    }
}
