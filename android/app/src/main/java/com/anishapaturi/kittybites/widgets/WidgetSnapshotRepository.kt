package com.anishapaturi.kittybites.widgets

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

data class WidgetMealSlot(
    val slot: String,
    val status: String, // none | planned | logged | eaten
    val dayMode: String,
    val planId: String?,
    val plannedCount: Int,
    val loggedCount: Int,
    val isNutritionallyComplete: Boolean,
    val plannedSummary: String,
    val loggedSummary: String,
    val plannedItemsDetail: String,
    val loggedItemsDetail: String,
    val deepLink: String
)

data class WidgetNextMeal(
    val available: Boolean,
    val allCompleted: Boolean,
    val slot: String?,
    val dayMode: String?,
    val summaryText: String,
    val quantitiesText: String,
    val kcal: Double?,
    val proteinG: Double?,
    val coverageStatus: String,
    val openDeepLink: String,
    val consumeDeepLink: String?,
    val emptyMessage: String
)

data class WidgetHistoryDay(
    val date: String,
    val dayShort: String,
    val dateLabel: String,
    val isToday: Boolean,
    val hasLogs: Boolean,
    val entryCount: Int,
    val kcal: Double?,
    val proteinG: Double?
)

data class WidgetPlannerDay(
    val date: String,
    val dayShort: String,
    val dayNum: String,
    val isToday: Boolean,
    val dayMode: String,
    val deepLink: String,
    val slotStatuses: Map<String, String>,
    val slotSummaries: Map<String, String>
)

data class WidgetSnapshotData(
    val schemaVersion: Int,
    val generatedAt: String,
    val currentDate: String,
    val isNewCalendarDay: Boolean,
    val lastSyncedAt: String?,
    val accountIdHash: String,
    val authState: String, // signed_out | onboarding_incomplete | ready
    val preferredName: String,
    val hideNutrition: Boolean,
    val syncStatus: String,
    val online: Boolean,
    val isStale: Boolean,
    val hasLogs: Boolean,
    val entryCount: Int,
    val overallCoverage: String,
    val hasIncompleteNutrition: Boolean,
    val kcal: Double?,
    val proteinG: Double?,
    val carbsG: Double?,
    val fatG: Double?,
    val fibreG: Double?,
    val kcalGoal: Double?,
    val proteinGoal: Double?,
    val kcalPct: Int?,
    val proteinPct: Int?,
    val kcalRemaining: Double?,
    val proteinRemaining: Double?,
    val kcalExceededBy: Double,
    val proteinExceededBy: Double,
    val todayMeals: List<WidgetMealSlot>,
    val nextPlannedMeal: WidgetNextMeal,
    val weeklyHistory: List<WidgetHistoryDay>,
    val avgKcal: Int?,
    val avgProteinG: Double?,
    val daysWithKcal: Int,
    val daysWithProtein: Int,
    val weeklyPlannerDays: List<WidgetPlannerDay>,
    val companionMessage: String,
    val companionSubtitle: String,
    val companionDeepLink: String
)

object WidgetSnapshotRepository {
    private const val SNAPSHOT_FILE = "kitty_widget_snapshot.json"
    private const val TMP_FILE = "kitty_widget_snapshot.json.tmp"
    private const val PREFS_NAME = "kitty_widget_meta"
    private const val KEY_PENDING_LINK = "pending_deep_link"

    fun localTodayStr(now: Date = Date()): String {
        val sdf = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        return sdf.format(now)
    }

    fun saveSnapshotJsonAtomic(context: Context, json: String) {
        val dir = context.filesDir
        val tmp = File(dir, TMP_FILE)
        val target = File(dir, SNAPSHOT_FILE)
        tmp.writeText(json, Charsets.UTF_8)
        if (!tmp.renameTo(target)) {
            target.writeText(json, Charsets.UTF_8)
            tmp.delete()
        }
    }

    fun clearSnapshot(context: Context, signedOutJson: String? = null) {
        val target = File(context.filesDir, SNAPSHOT_FILE)
        if (!signedOutJson.isNullOrBlank()) {
            saveSnapshotJsonAtomic(context, signedOutJson)
        } else if (target.exists()) {
            target.delete()
        }
        setPendingDeepLink(context, null)
    }

    fun readSnapshot(context: Context, todayOverride: String? = null): WidgetSnapshotData {
        val target = File(context.filesDir, SNAPSHOT_FILE)
        val today = todayOverride ?: localTodayStr()
        if (!target.exists()) {
            return neutralSnapshot(today, "snapshot_missing")
        }
        return try {
            val raw = target.readText(Charsets.UTF_8)
            parseSnapshotJson(raw, today)
        } catch (_: Exception) {
            neutralSnapshot(today, "snapshot_error")
        }
    }

    fun setPendingDeepLink(context: Context, url: String?) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        if (url.isNullOrBlank()) {
            prefs.edit().remove(KEY_PENDING_LINK).apply()
        } else {
            prefs.edit().putString(KEY_PENDING_LINK, url).apply()
        }
    }

    fun consumePendingDeepLink(context: Context): String? {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val url = prefs.getString(KEY_PENDING_LINK, null)
        if (url != null) {
            prefs.edit().remove(KEY_PENDING_LINK).apply()
        }
        return url
    }

    private fun optNullableDouble(obj: JSONObject?, key: String): Double? {
        if (obj == null || !obj.has(key) || obj.isNull(key)) return null
        val v = obj.optDouble(key, Double.NaN)
        return if (v.isNaN()) null else v
    }

    private fun optNullableInt(obj: JSONObject?, key: String): Int? {
        if (obj == null || !obj.has(key) || obj.isNull(key)) return null
        return obj.optInt(key)
    }

    private fun joinItemSummaries(arr: JSONArray?): Pair<String, String> {
        if (arr == null || arr.length() == 0) return "" to ""
        val names = mutableListOf<String>()
        val details = mutableListOf<String>()
        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            val name = item.optString("name", "").trim()
            if (name.isEmpty()) continue
            names.add(name)
            val qty = item.optDouble("quantity", 0.0)
            val unit = item.optString("unit", "g")
            val qtyStr = if (qty > 0) {
                val fmt = if (qty % 1.0 == 0.0) qty.toInt().toString() else String.format(Locale.US, "%.1f", qty)
                "$fmt $unit "
            } else ""
            details.add("$qtyStr$name")
        }
        return names.joinToString(" + ") to details.joinToString(" · ")
    }

    fun parseSnapshotJson(rawJson: String, todayDateStr: String = localTodayStr()): WidgetSnapshotData {
        val root = JSONObject(rawJson)
        val authState = root.optString("authState", "signed_out")
        val snapDate = root.optString("currentDate", todayDateStr)
        val isNewDay = snapDate.isNotBlank() && snapDate != todayDateStr

        if (authState == "signed_out") {
            return neutralSnapshot(todayDateStr, "signed_out")
        }

        val syncObj = root.optJSONObject("sync")
        val privacyObj = root.optJSONObject("privacy")
        val hideNutrition = privacyObj?.optBoolean("hideNutrition", false) ?: false

        val tn = root.optJSONObject("todayNutrition")
        val goals = tn?.optJSONObject("goals")
        val prog = tn?.optJSONObject("progress")
        val rem = tn?.optJSONObject("remaining")

        // On local midnight rollover, never carry yesterday's totals forward as today's totals!
        val hasLogs = if (isNewDay) false else (tn?.optBoolean("hasLogs", false) ?: false)
        val entryCount = if (isNewDay) 0 else (tn?.optInt("entryCount", 0) ?: 0)
        val overallCoverage = if (isNewDay) "none" else (tn?.optString("overallCoverage", "none") ?: "none")
        val hasIncomplete = if (isNewDay) false else (tn?.optBoolean("hasIncompleteNutrition", false) ?: false)

        val mealsArr = root.optJSONArray("todayMeals")
        val defaultSlots = listOf("Breakfast", "Lunch", "Snack", "Dinner")
        val meals = if (isNewDay || mealsArr == null) {
            defaultSlots.map { s ->
                WidgetMealSlot(
                    slot = s, status = "none", dayMode = "home", planId = null,
                    plannedCount = 0, loggedCount = 0, isNutritionallyComplete = false,
                    plannedSummary = "", loggedSummary = "", plannedItemsDetail = "", loggedItemsDetail = "",
                    deepLink = "kittybites://diary?meal=${s.lowercase(Locale.US)}"
                )
            }
        } else {
            (0 until mealsArr.length()).mapNotNull { i ->
                val m = mealsArr.optJSONObject(i) ?: return@mapNotNull null
                val (pSum, pDet) = joinItemSummaries(m.optJSONArray("plannedItems"))
                val (lSum, lDet) = joinItemSummaries(m.optJSONArray("loggedItems"))
                WidgetMealSlot(
                    slot = m.optString("slot", "Meal"),
                    status = m.optString("status", "none"),
                    dayMode = m.optString("dayMode", "home"),
                    planId = if (m.isNull("planId")) null else m.optString("planId", ""),
                    plannedCount = m.optInt("plannedCount", 0),
                    loggedCount = m.optInt("loggedCount", 0),
                    isNutritionallyComplete = m.optBoolean("isNutritionallyComplete", false),
                    plannedSummary = pSum,
                    loggedSummary = lSum,
                    plannedItemsDetail = pDet,
                    loggedItemsDetail = lDet,
                    deepLink = m.optString("deepLink", "kittybites://diary")
                )
            }
        }

        val nmObj = root.optJSONObject("nextPlannedMeal")
        val nextMeal = if (isNewDay || nmObj == null) {
            WidgetNextMeal(
                available = false, allCompleted = false, slot = null, dayMode = null,
                summaryText = "", quantitiesText = "", kcal = null, proteinG = null,
                coverageStatus = "none", openDeepLink = "kittybites://planner?date=$todayDateStr",
                consumeDeepLink = null, emptyMessage = "Open Kitty Bites to refresh today’s plan ♡"
            )
        } else {
            val (_, nmDet) = joinItemSummaries(nmObj.optJSONArray("items"))
            val est = nmObj.optJSONObject("estimatedNutrition")
            WidgetNextMeal(
                available = nmObj.optBoolean("available", false),
                allCompleted = nmObj.optBoolean("allCompleted", false),
                slot = if (nmObj.isNull("slot")) null else nmObj.optString("slot", ""),
                dayMode = if (nmObj.isNull("dayMode")) null else nmObj.optString("dayMode", ""),
                summaryText = nmObj.optString("summaryText", ""),
                quantitiesText = nmDet,
                kcal = if (hideNutrition) null else optNullableDouble(est, "kcal"),
                proteinG = if (hideNutrition) null else optNullableDouble(est, "proteinG"),
                coverageStatus = est?.optString("coverageStatus", "none") ?: "none",
                openDeepLink = nmObj.optString("openDeepLink", "kittybites://planner"),
                consumeDeepLink = if (nmObj.isNull("consumeDeepLink")) null else nmObj.optString("consumeDeepLink", ""),
                emptyMessage = if (nmObj.isNull("emptyMessage")) "No meals planned for today yet." else nmObj.optString("emptyMessage", "No meals planned for today yet.")
            )
        }

        val whObj = root.optJSONObject("weeklyHistory")
        val whDaysArr = whObj?.optJSONArray("days")
        val historyDays = mutableListOf<WidgetHistoryDay>()
        if (whDaysArr != null) {
            for (i in 0 until whDaysArr.length()) {
                val d = whDaysArr.optJSONObject(i) ?: continue
                historyDays.add(
                    WidgetHistoryDay(
                        date = d.optString("date", ""),
                        dayShort = d.optString("dayShort", ""),
                        dateLabel = d.optString("dateLabel", ""),
                        isToday = d.optString("date", "") == todayDateStr,
                        hasLogs = d.optBoolean("hasLogs", false),
                        entryCount = d.optInt("entryCount", 0),
                        kcal = if (hideNutrition) null else optNullableDouble(d, "kcal"),
                        proteinG = if (hideNutrition) null else optNullableDouble(d, "proteinG")
                    )
                )
            }
        }
        val avgObj = whObj?.optJSONObject("averages")

        val wpObj = root.optJSONObject("weeklyPlanner")
        val wpDaysArr = wpObj?.optJSONArray("days")
        val plannerDays = mutableListOf<WidgetPlannerDay>()
        if (wpDaysArr != null) {
            for (i in 0 until wpDaysArr.length()) {
                val d = wpDaysArr.optJSONObject(i) ?: continue
                val slotsObj = d.optJSONObject("slots")
                val statusMap = mutableMapOf<String, String>()
                val sumMap = mutableMapOf<String, String>()
                for (s in defaultSlots) {
                    val sObj = slotsObj?.optJSONObject(s)
                    statusMap[s] = sObj?.optString("status", "none") ?: "none"
                    sumMap[s] = sObj?.optString("summary", "") ?: ""
                }
                plannerDays.add(
                    WidgetPlannerDay(
                        date = d.optString("date", ""),
                        dayShort = d.optString("dayShort", ""),
                        dayNum = d.optString("dayNum", ""),
                        isToday = d.optString("date", "") == todayDateStr,
                        dayMode = d.optString("dayMode", "home"),
                        deepLink = d.optString("deepLink", "kittybites://planner"),
                        slotStatuses = statusMap,
                        slotSummaries = sumMap
                    )
                )
            }
        }

        val compObj = root.optJSONObject("kittyCompanion")

        return WidgetSnapshotData(
            schemaVersion = root.optInt("schemaVersion", 1),
            generatedAt = root.optString("generatedAt", ""),
            currentDate = todayDateStr,
            isNewCalendarDay = isNewDay,
            lastSyncedAt = if (root.isNull("lastSyncedAt")) null else root.optString("lastSyncedAt", ""),
            accountIdHash = root.optString("accountIdHash", "unknown"),
            authState = authState,
            preferredName = root.optString("preferredName", ""),
            hideNutrition = hideNutrition,
            syncStatus = syncObj?.optString("status", "synced") ?: "synced",
            online = syncObj?.optBoolean("online", true) ?: true,
            isStale = isNewDay || (syncObj?.optBoolean("isStale", false) ?: false),
            hasLogs = hasLogs,
            entryCount = entryCount,
            overallCoverage = overallCoverage,
            hasIncompleteNutrition = hasIncomplete,
            kcal = if (isNewDay || hideNutrition) null else optNullableDouble(tn, "kcal"),
            proteinG = if (isNewDay || hideNutrition) null else optNullableDouble(tn, "proteinG"),
            carbsG = if (isNewDay || hideNutrition) null else optNullableDouble(tn, "carbsG"),
            fatG = if (isNewDay || hideNutrition) null else optNullableDouble(tn, "fatG"),
            fibreG = if (isNewDay || hideNutrition) null else optNullableDouble(tn, "fibreG"),
            kcalGoal = if (hideNutrition) null else optNullableDouble(goals, "kcal"),
            proteinGoal = if (hideNutrition) null else optNullableDouble(goals, "proteinG"),
            kcalPct = if (isNewDay || hideNutrition) null else optNullableInt(prog, "kcalPct"),
            proteinPct = if (isNewDay || hideNutrition) null else optNullableInt(prog, "proteinPct"),
            kcalRemaining = if (isNewDay || hideNutrition) null else optNullableDouble(rem, "kcal"),
            proteinRemaining = if (isNewDay || hideNutrition) null else optNullableDouble(rem, "proteinG"),
            kcalExceededBy = if (isNewDay || hideNutrition) 0.0 else (rem?.optDouble("kcalExceededBy", 0.0) ?: 0.0),
            proteinExceededBy = if (isNewDay || hideNutrition) 0.0 else (rem?.optDouble("proteinExceededBy", 0.0) ?: 0.0),
            todayMeals = meals,
            nextPlannedMeal = nextMeal,
            weeklyHistory = historyDays,
            avgKcal = if (hideNutrition) null else optNullableInt(avgObj, "avgKcal"),
            avgProteinG = if (hideNutrition) null else optNullableDouble(avgObj, "avgProteinG"),
            daysWithKcal = if (hideNutrition) 0 else (avgObj?.optInt("daysWithKcal", 0) ?: 0),
            daysWithProtein = if (hideNutrition) 0 else (avgObj?.optInt("daysWithProtein", 0) ?: 0),
            weeklyPlannerDays = plannerDays,
            companionMessage = if (isNewDay) "Good morning! Your food journal is ready ♡" else (compObj?.optString("message", "Your food journal is ready whenever you are!") ?: "Your food journal is ready whenever you are!"),
            companionSubtitle = if (isNewDay) "Tap to refresh today’s summary" else (compObj?.optString("subtitle", "") ?: ""),
            companionDeepLink = compObj?.optString("targetDeepLink", "kittybites://kitty") ?: "kittybites://kitty"
        )
    }

    fun neutralSnapshot(todayDateStr: String, reason: String = "signed_out"): WidgetSnapshotData {
        val defaultSlots = listOf("Breakfast", "Lunch", "Snack", "Dinner").map { s ->
            WidgetMealSlot(
                slot = s, status = "none", dayMode = "home", planId = null,
                plannedCount = 0, loggedCount = 0, isNutritionallyComplete = false,
                plannedSummary = "", loggedSummary = "", plannedItemsDetail = "", loggedItemsDetail = "",
                deepLink = "kittybites://home"
            )
        }
        return WidgetSnapshotData(
            schemaVersion = 1,
            generatedAt = "",
            currentDate = todayDateStr,
            isNewCalendarDay = false,
            lastSyncedAt = null,
            accountIdHash = "signed_out",
            authState = "signed_out",
            preferredName = "",
            hideNutrition = false,
            syncStatus = reason,
            online = true,
            isStale = false,
            hasLogs = false,
            entryCount = 0,
            overallCoverage = "none",
            hasIncompleteNutrition = false,
            kcal = null, proteinG = null, carbsG = null, fatG = null, fibreG = null,
            kcalGoal = null, proteinGoal = null,
            kcalPct = null, proteinPct = null,
            kcalRemaining = null, proteinRemaining = null,
            kcalExceededBy = 0.0, proteinExceededBy = 0.0,
            todayMeals = defaultSlots,
            nextPlannedMeal = WidgetNextMeal(
                available = false, allCompleted = false, slot = null, dayMode = null,
                summaryText = "", quantitiesText = "", kcal = null, proteinG = null,
                coverageStatus = "none", openDeepLink = "kittybites://home",
                consumeDeepLink = null, emptyMessage = "Sign in to Kitty Bites to view your meals ♡"
            ),
            weeklyHistory = emptyList(),
            avgKcal = null, avgProteinG = null, daysWithKcal = 0, daysWithProtein = 0,
            weeklyPlannerDays = emptyList(),
            companionMessage = "Sign in to view your food journal & plans ♡",
            companionSubtitle = "Your pastel diary is waiting",
            companionDeepLink = "kittybites://home"
        )
    }
}
