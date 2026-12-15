package com.anishapaturi.kittybites.widgets

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import androidx.core.content.ContextCompat
import com.anishapaturi.kittybites.R
import java.util.Locale
import kotlin.math.max
import kotlin.math.min

object WidgetCharts {

    fun renderProteinRing(
        context: Context,
        proteinG: Double?,
        goalG: Double?,
        sizePx: Int = 220
    ): Bitmap {
        val bmp = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        val cx = sizePx / 2f
        val cy = sizePx / 2f
        val stroke = sizePx * 0.11f
        val pad = stroke / 2f + 6f
        val oval = RectF(pad, pad, sizePx - pad, sizePx - pad)

        val trackPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = stroke
            strokeCap = Paint.Cap.ROUND
            color = ContextCompat.getColor(context, R.color.kb_border)
        }
        canvas.drawArc(oval, 0f, 360f, false, trackPaint)

        val pct = if (proteinG != null && goalG != null && goalG > 0) {
            min(1f, max(0f, (proteinG / goalG).toFloat()))
        } else 0f

        if (pct > 0f) {
            val arcPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                style = Paint.Style.STROKE
                strokeWidth = stroke
                strokeCap = Paint.Cap.ROUND
                color = ContextCompat.getColor(context, R.color.kb_cherry)
            }
            canvas.drawArc(oval, -90f, pct * 360f, false, arcPaint)
        }

        val cocoa = ContextCompat.getColor(context, R.color.kb_cocoa)
        val muted = ContextCompat.getColor(context, R.color.kb_muted)

        val valuePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = cocoa
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textSize = sizePx * 0.21f
        }
        val subPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = muted
            textAlign = Paint.Align.CENTER
            textSize = sizePx * 0.11f
        }

        val valLabel = if (proteinG != null) {
            if (proteinG % 1.0 == 0.0) "${proteinG.toInt()}g" else String.format(Locale.US, "%.1fg", proteinG)
        } else "—"
        canvas.drawText(valLabel, cx, cy + sizePx * 0.05f, valuePaint)

        val subLabel = if (goalG != null && proteinG != null) {
            "${((proteinG / goalG) * 100).toInt()}%"
        } else if (goalG != null) {
            "0/${goalG.toInt()}g"
        } else {
            "protein"
        }
        canvas.drawText(subLabel, cx, cy + sizePx * 0.20f, subPaint)
        return bmp
    }

    fun renderWeeklyBarChart(
        context: Context,
        days: List<WidgetHistoryDay>,
        useCalories: Boolean,
        goalValue: Double?,
        widthPx: Int = 560,
        heightPx: Int = 180
    ): Bitmap {
        val bmp = Bitmap.createBitmap(widthPx, heightPx, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)

        val cocoa = ContextCompat.getColor(context, R.color.kb_cocoa)
        val muted = ContextCompat.getColor(context, R.color.kb_muted)
        val barNormal = ContextCompat.getColor(context, R.color.kb_strawberry)
        val barToday = ContextCompat.getColor(context, R.color.kb_cherry)
        val emptyDash = ContextCompat.getColor(context, R.color.kb_border)

        val topPad = 24f
        val bottomPad = 34f
        val chartHeight = heightPx - topPad - bottomPad

        val values = days.map { if (useCalories) it.kcal else it.proteinG }
        val maxVal = max(
            goalValue ?: 0.0,
            values.filterNotNull().maxOrNull() ?: if (useCalories) 2000.0 else 60.0
        ).coerceAtLeast(1.0)

        // Optional dashed goal line
        if (goalValue != null && goalValue > 0) {
            val gy = topPad + chartHeight * (1f - (goalValue / maxVal).toFloat().coerceIn(0f, 1f))
            val goalPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = ContextCompat.getColor(context, R.color.kb_accent)
                strokeWidth = 2f
                pathEffect = DashPathEffect(floatArrayOf(8f, 6f), 0f)
            }
            canvas.drawLine(12f, gy, widthPx - 12f, gy, goalPaint)
        }

        val count = max(1, days.size)
        val slotW = (widthPx - 24f) / count
        val barW = slotW * 0.52f

        val labelPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = muted
            textAlign = Paint.Align.CENTER
            textSize = 20f
        }
        val valPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = cocoa
            textAlign = Paint.Align.CENTER
            textSize = 18f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
        val barPaint = Paint(Paint.ANTI_ALIAS_FLAG)
        val emptyPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = emptyDash
            strokeWidth = 4f
            strokeCap = Paint.Cap.ROUND
        }

        days.forEachIndexed { idx, day ->
            val cx = 12f + slotW * idx + slotW / 2f
            val v = if (useCalories) day.kcal else day.proteinG
            val baseY = topPad + chartHeight

            if (!day.hasLogs || v == null) {
                // Missing-data baseline indicator (distinct from confirmed 0!)
                canvas.drawLine(cx - barW * 0.35f, baseY - 3f, cx + barW * 0.35f, baseY - 3f, emptyPaint)
                canvas.drawText("—", cx, baseY - 12f, labelPaint)
            } else {
                val frac = (v / maxVal).toFloat().coerceIn(0.04f, 1f)
                val barH = max(8f, chartHeight * frac)
                val rect = RectF(cx - barW / 2f, baseY - barH, cx + barW / 2f, baseY)
                barPaint.color = if (day.isToday) barToday else barNormal
                canvas.drawRoundRect(rect, 10f, 10f, barPaint)
                val txt = if (useCalories) "${v.toInt()}" else "${v.toInt()}g"
                canvas.drawText(txt, cx, rect.top - 6f, valPaint)
            }

            val dayColor = if (day.isToday) barToday else muted
            labelPaint.color = dayColor
            labelPaint.typeface = if (day.isToday) Typeface.create(Typeface.DEFAULT, Typeface.BOLD) else Typeface.DEFAULT
            canvas.drawText(day.dayShort, cx, heightPx - 8f, labelPaint)
        }

        return bmp
    }
}
