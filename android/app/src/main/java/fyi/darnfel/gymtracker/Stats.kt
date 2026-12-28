package fyi.darnfel.gymtracker

import java.util.Locale

fun display(n: Double) = String.format(Locale.US, "%.2f", n).trimEnd('0').trimEnd('.')

fun matches(e: Obj, target: Obj) = e.str("kind") == target.str("kind") &&
    e.str("unit") == target.str("unit") &&
    if (e.str("exerciseId").isNotEmpty() && target.str("exerciseId").isNotEmpty())
        e.str("exerciseId") == target.str("exerciseId")
    else e.str("name").trim().equals(target.str("name").trim(), true)

fun metric(sets: List<Obj>, mode: String): Double? {
    fun load(s: Obj) = s.getDouble("load")
    return when (mode) {
        "Strength estimate" -> sets.filter { load(it) > 0 }.maxOfOrNull {
            val reps = it.getInt("reps")
            if (reps == 1) load(it) else load(it) * (1 + reps/30.0)
        }
        "Total lifted" -> sets.sumOf { load(it) * it.getInt("reps") }
        "Least support" -> sets.minOfOrNull(::load)
        else -> sets.maxOfOrNull(::load)
    }
}

fun record(workout: Obj, lift: Obj, history: List<Obj>): String? {
    fun sets(w: Obj) = w.rows("exercises").filter { matches(it, lift) }.flatMap { it.rows("sets") }
    val prior = history.filter { it.str("completedAt") < workout.str("completedAt") }.flatMap(::sets)
    if (prior.isEmpty()) return null
    val current = sets(workout)
    val assisted = lift.str("kind") == "assistance"
    val label = if (assisted) "Least support" else "Heaviest weight"
    val now = metric(current, label) ?: return null
    val best = metric(prior, label) ?: return null
    if (if (assisted) now < best else now > best) return "$label • ${display(now)} ${lift.str("unit")}"
    current.forEach { set ->
        val load = set.getDouble("load")
        val reps = prior.filter { it.getDouble("load") == load }.maxOfOrNull { it.getInt("reps") }
        if (reps != null && set.getInt("reps") > reps) return "Rep best at ${display(load)} ${lift.str("unit")}"
    }
    return null
}
