package fyi.darnfel.gymtracker

import java.time.LocalDate
import org.junit.Assert.*
import org.junit.Test

class ComparisonStatsTest {
    @Test fun gapsAreNotZeros() {
        val date = LocalDate.parse("2026-12-30")
        val rows = listOf(obj("localDate" to "2026-12-30", "steps" to 0),
            obj("localDate" to "2027-01-01", "steps" to 200))
        val values = series(rows, "steps", date, date.plusDays(2))
        assertEquals(listOf(0, null, 200), values)
        assertEquals(100, mean(values))
        assertNull(mean(series(rows, "sleepMinutes", date, date.plusDays(2))))
    }
    @Test fun weeklyTotalsRequireCompleteWeeks() {
        assertNull(weekly(List(6) { 100 } + listOf(null)))
        assertEquals(1050, weekly(List(7) { 100 } + List(7) { 200 } + listOf(999)))
    }
}
