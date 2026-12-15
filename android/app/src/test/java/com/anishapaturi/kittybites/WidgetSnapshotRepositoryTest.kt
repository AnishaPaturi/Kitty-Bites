package com.anishapaturi.kittybites

import com.anishapaturi.kittybites.widgets.WidgetSnapshotRepository
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WidgetSnapshotRepositoryTest {

    @Test
    fun parsesReadySnapshotAndPreservesNulls() {
        val json = """
            {
              "schemaVersion": 1,
              "generatedAt": "2026-12-15T10:00:00.000Z",
              "currentDate": "2026-12-15",
              "lastSyncedAt": "2026-12-15T10:00:00.000Z",
              "accountIdHash": "kb_12345678",
              "authState": "ready",
              "preferredName": "Anisha",
              "privacy": { "hideNutrition": false },
              "sync": { "status": "synced", "online": true, "isStale": false },
              "todayNutrition": {
                "hasLogs": true,
                "entryCount": 2,
                "overallCoverage": "partial",
                "hasIncompleteNutrition": true,
                "kcal": 820.0,
                "proteinG": 34.5,
                "carbsG": null,
                "fatG": 22.0,
                "fibreG": null,
                "goals": { "kcal": null, "proteinG": 60.0 },
                "progress": { "kcalPct": null, "proteinPct": 58 },
                "remaining": { "kcal": null, "proteinG": 25.5, "kcalExceededBy": 0, "proteinExceededBy": 0 }
              },
              "todayMeals": [
                {
                  "slot": "Breakfast",
                  "status": "eaten",
                  "dayMode": "home",
                  "plannedCount": 1,
                  "loggedCount": 1,
                  "isNutritionallyComplete": false,
                  "plannedItems": [{ "name": "Pesarattu", "quantity": 2, "unit": "piece", "grams": 190 }],
                  "loggedItems": [{ "name": "Pesarattu", "quantity": 2, "unit": "piece", "grams": 190 }],
                  "deepLink": "kittybites://diary?meal=breakfast"
                }
              ],
              "nextPlannedMeal": {
                "available": true,
                "allCompleted": false,
                "slot": "Lunch",
                "dayMode": "office",
                "summaryText": "Brown rice + Rajma",
                "items": [{ "name": "Brown rice", "quantity": 1, "unit": "bowl", "grams": 180 }],
                "estimatedNutrition": { "kcal": 480, "proteinG": 18, "coverageStatus": "estimated" },
                "openDeepLink": "kittybites://planner?date=2026-12-15&slot=lunch",
                "consumeDeepLink": "kittybites://planner?date=2026-12-15&slot=lunch&consumePlanId=plan-1"
              },
              "weeklyHistory": { "days": [], "averages": { "daysWithKcal": 1, "daysWithProtein": 1, "avgKcal": 820, "avgProteinG": 34.5 } },
              "weeklyPlanner": { "days": [] },
              "kittyCompanion": { "message": "Your next planned lunch is ready to view ♡", "subtitle": "Brown rice + Rajma", "targetDeepLink": "kittybites://planner" }
            }
        """.trimIndent()

        val parsed = WidgetSnapshotRepository.parseSnapshotJson(json, "2026-12-15")
        assertEquals("ready", parsed.authState)
        assertFalse(parsed.isNewCalendarDay)
        assertEquals(820.0, parsed.kcal!!, 0.01)
        assertNull(parsed.carbsG)
        assertNull(parsed.kcalGoal)
        assertNull(parsed.kcalPct)
        assertEquals(58, parsed.proteinPct)
        assertEquals(25.5, parsed.proteinRemaining!!, 0.01)
        assertTrue(parsed.nextPlannedMeal.available)
        assertEquals("Lunch", parsed.nextPlannedMeal.slot)
    }

    @Test
    fun midnightRolloverClearsYesterdaysTotals() {
        val json = """
            {
              "schemaVersion": 1,
              "currentDate": "2026-12-14",
              "authState": "ready",
              "todayNutrition": {
                "hasLogs": true,
                "entryCount": 3,
                "kcal": 1500.0,
                "proteinG": 55.0
              }
            }
        """.trimIndent()

        val parsed = WidgetSnapshotRepository.parseSnapshotJson(json, "2026-12-15")
        assertTrue(parsed.isNewCalendarDay)
        assertFalse(parsed.hasLogs)
        assertEquals(0, parsed.entryCount)
        assertNull(parsed.kcal)
        assertNull(parsed.proteinG)
    }

    @Test
    fun signedOutReturnsNeutralState() {
        val json = """{ "authState": "signed_out", "currentDate": "2026-12-15", "todayNutrition": { "kcal": 999 } }"""
        val parsed = WidgetSnapshotRepository.parseSnapshotJson(json, "2026-12-15")
        assertEquals("signed_out", parsed.authState)
        assertNull(parsed.kcal)
        assertFalse(parsed.nextPlannedMeal.available)
    }

    @Test
    fun privacyModeMasksNutritionValues() {
        val json = """
            {
              "schemaVersion": 1,
              "currentDate": "2026-12-15",
              "authState": "ready",
              "privacy": { "hideNutrition": true },
              "todayNutrition": { "hasLogs": true, "entryCount": 1, "kcal": 400.0, "proteinG": 20.0 }
            }
        """.trimIndent()
        val parsed = WidgetSnapshotRepository.parseSnapshotJson(json, "2026-12-15")
        assertTrue(parsed.hideNutrition)
        assertNull(parsed.kcal)
        assertNull(parsed.proteinG)
    }
}
