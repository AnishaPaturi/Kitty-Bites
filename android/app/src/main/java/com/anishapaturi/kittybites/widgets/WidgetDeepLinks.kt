package com.anishapaturi.kittybites.widgets

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import com.anishapaturi.kittybites.MainActivity

object WidgetDeepLinks {
    fun buildLaunchPendingIntent(context: Context, url: String, requestSalt: Int = 0): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            action = Intent.ACTION_VIEW
            data = Uri.parse(url)
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_SINGLE_TOP or
                Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("kitty_widget_deep_link", url)
        }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0
        val reqCode = (url.hashCode() * 31) + requestSalt
        return PendingIntent.getActivity(context, reqCode, intent, flags)
    }
}
