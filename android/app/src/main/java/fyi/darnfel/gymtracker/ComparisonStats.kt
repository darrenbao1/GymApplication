package fyi.darnfel.gymtracker

import java.time.LocalDate
import java.time.temporal.ChronoUnit
import kotlin.math.roundToInt

fun series(days: List<Obj>, key: String, first: LocalDate, last: LocalDate): List<Int?> {
    val values = days.associateBy { it.str("localDate") }
    return List(ChronoUnit.DAYS.between(first, last).toInt() + 1) { index ->
        values[first.plusDays(index.toLong()).toString()]?.takeUnless { it.isNull(key) }?.getInt(key)
    }
}

fun mean(values: List<Int?>) = values.filterNotNull().takeIf { it.isNotEmpty() }?.average()?.roundToInt()

fun weekly(values: List<Int?>) = mean(values.chunked(7).filter { it.size == 7 && null !in it }.map { it.filterNotNull().sum() })
