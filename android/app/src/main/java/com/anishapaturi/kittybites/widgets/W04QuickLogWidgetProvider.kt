package com.anishapaturi.kittybites.widgets

import android.content.Context
import android.os.Bundle
import android.widget.RemoteViews
import com.anishapaturi.kittybites.R

class W04QuickLogWidgetProvider : BaseKittyWidgetProvider() {
    override fun buildRemoteViews(
        context: Context,
        appWidgetId: Int,
        options: Bundle,
        data: WidgetSnapshotData
    ): RemoteViews {
        val rv = RemoteViews(context.packageName, R.layout.widget_w04_quicklog)
        val shortcuts = listOf(
            R.id.w04_btn_breakfast to "kittybites://diary?meal=breakfast&openModal=1",
            R.id.w04_btn_lunch to "kittybites://diary?meal=lunch&openModal=1",
            R.id.w04_btn_snack to "kittybites://diary?meal=snack&openModal=1",
            R.id.w04_btn_dinner to "kittybites://diary?meal=dinner&openModal=1"
        )
        shortcuts.forEachIndexed { idx, (viewId, url) ->
            rv.setOnClickPendingIntent(
                viewId,
                WidgetDeepLinks.buildLaunchPendingIntent(context, url, 400 + appWidgetId * 10 + idx)
            )
        }
        return rv
    }
}
