package fyi.darnfel.gymtracker

import org.junit.Assert.*
import org.junit.Test
import java.time.*

class DailyHealthTest {
    @Test fun midnightBoundsRespectClockChanges() {
        val zone = ZoneId.of("America/New_York")
        val day = LocalDate.parse("2026-03-08")
        val (start, end) = foodWindow(day, zone)
        assertEquals(23, Duration.between(start, end).toHours())
        assertEquals(end, foodWindow(day.plusDays(1), zone).first)
    }

    @Test fun missingFoodIsDistinctFromZero() {
        assertEquals("com.myfitnesspal.android", FOOD_SOURCE)
        assertTrue(NutritionTotals(null, null, null, null).empty)
        assertFalse(NutritionTotals(null, 0.0, null, null).empty)
        assertEquals("—", nutrient(null, "g"))
        assertEquals("0 kcal", nutrient(0.0, "kcal"))
        assertEquals("2001 kcal", nutrient(2000.6, "kcal"))
    }

    @Test fun weightValidationAndConversion() {
        assertEquals(70.25, readWeight("70,25", false)!!, 0.0001)
        val kg = readWeight("150.25", true)!!
        assertEquals(68.152, kg, 0.01)
        assertEquals("150.25", weightText(kg, true))
        listOf("", "-20", "0", "1001", "NaN", "1e2", "75.123").forEach { assertNull(readWeight(it, false)) }
    }

    @Test fun oneEntryPerDateNewestFirst() {
        val entries = mutableMapOf("2026-12-01" to "80", "2026-12-02" to "79", "unit" to "lb")
        entries["2026-12-02"] = "78.5"
        assertEquals(listOf(78.5, 80.0), weightHistory(entries).values.toList())
        entries.remove("2026-12-02")
        assertEquals(1, weightHistory(entries).size)
    }
}
