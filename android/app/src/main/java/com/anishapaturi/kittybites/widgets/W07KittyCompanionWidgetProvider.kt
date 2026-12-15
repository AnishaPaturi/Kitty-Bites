package com.anishapaturi.kittybites.widgets

import android.content.Context
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import com.anishapaturi.kittybites.R

class W07KittyCompanionWidgetProvider : BaseKittyWidgetProvider() {
    override fun buildRemoteViews(
        context: Context,
        appWidgetId: Int,
        options: Bundle,
        data: WidgetSnapshotData
    ): RemoteViews {
        val rv = RemoteViews(context.packageName, R.layout.widget_w07_kitty)
        rv.setOnClickPendingIntent(
            R.id.w07_root,
            WidgetDeepLinks.buildLaunchPendingIntent(context, data.companionDeepLink, 700 + appWidgetId)
        )
        rv.setTextViewText(R.id.w07_message, data.companionMessage)

        val isMedium = minWidthDp(options) >= 210
        if (isMedium && data.companionSubtitle.isNotBlank()) {
            rv.setViewVisibility(R.id.w07_subtitle, View.VISIBLE)
            rv.setTextViewText(R.id.w07_subtitle, data.companionSubtitle)
        } else {
            rv.setViewVisibility(R.id.w07_subtitle, View.GONE)
        }
        return rv
    }
}
