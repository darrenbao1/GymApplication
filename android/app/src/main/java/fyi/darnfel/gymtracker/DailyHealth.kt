package fyi.darnfel.gymtracker

import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.roundToInt

const val FOOD_SOURCE = "com.myfitnesspal.android"

data class NutritionTotals(
    val calories: Double?,
    val protein: Double?,
    val fat: Double?,
    val carbs: Double?
) {
    val empty get() = listOf(calories, protein, fat, carbs).all { it == null }
}

fun foodWindow(day: LocalDate, zone: ZoneId) =
    day.atStartOfDay(zone).toInstant() to day.plusDays(1).atStartOfDay(zone).toInstant()

fun nutrient(value: Double?, unit: String): String = when {
    value == null -> "—"
    unit == "kcal" -> "${value.roundToInt()} kcal"
    else -> "${"%.1f".format(value)} $unit"
}

private const val KG_PER_POUND = 0.45359237

fun readWeight(input: String, pounds: Boolean): Double? {
    val normalized = input.trim().replace(',', '.')
    if (!normalized.matches(Regex("[0-9]{1,4}([.][0-9]{1,2})?"))) return null
    val kg = normalized.toDouble() * if (pounds) KG_PER_POUND else 1.0
    return kg.takeIf { it in 0.01..1000.0 }
}

fun weightText(kg: Double, pounds: Boolean): String =
    "%.2f".format(java.util.Locale.US, if (pounds) kg / KG_PER_POUND else kg)
        .trimEnd('0').trimEnd('.')

fun weightHistory(entries: Map<String, *>) = entries.mapNotNull { (date, raw) ->
    val day = runCatching { LocalDate.parse(date) }.getOrNull() ?: return@mapNotNull null
    val kg = (raw as? String)?.toDoubleOrNull()?.takeIf { it in 0.01..1000.0 } ?: return@mapNotNull null
    day to kg
}.toMap().toSortedMap(reverseOrder())
