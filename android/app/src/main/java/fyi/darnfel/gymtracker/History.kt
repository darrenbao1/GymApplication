package fyi.darnfel.gymtracker

import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import java.time.LocalDate
import kotlin.math.roundToInt

@Composable fun History(data: Obj) {
    val workouts = data.rows("workouts")
    var page by remember { mutableStateOf("Workouts") }
    Banner("History", "${workouts.size} workouts • ${data.rows("cycles").size} cycles")
    Choices(page, listOf("Workouts", "Cycles", "Past plans")) { page = it }
    when (page) {
        "Workouts" -> {
            var period by remember { mutableStateOf("All time") }
            Choices(period, ranges.keys.toList()) { period = it }
            val filtered = workouts.filter { within(it, period) }
            if (filtered.isEmpty()) Hint("No workouts in this period.")
            filtered.forEachIndexed { i, w ->
                key(w.str("id")) {
                    var open by remember { mutableStateOf(i == 0) }
                    Panel {
                        Heading(w.str("dayType") + " • " + w.date())
                        Hint(w.str("planName") + " • " + w.str("dayLabel") +
                            if (w.isNull("durationSeconds")) "" else " • ${w.optLong("durationSeconds")/60} min")
                        Link(if (open) "Hide sets" else "Show sets") { open = !open }
                        if (open) w.rows("exercises").forEach { e ->
                            Text(e.str("name"))
                            SetList(e.rows("sets"), e.str("unit"))
                            record(w, e, workouts)?.let { Text("Personal best • $it", color = blue) }
                            ProgressLink(data, e)
                        }
                    }
                }
            }
        }
        "Cycles" -> data.rows("cycles").forEach { c ->
            val plans = data.rows("archivedPlans") + listOfNotNull(data.optJSONObject("activePlan"))
            Panel {
                Heading((plans.find { it.str("id") == c.str("planId") }?.str("name") ?: "Plan") + " • Cycle " + c.str("number"))
                Hint(c.str("startDate") + if (c.isNull("closedAt")) " • Active" else " • Closed")
                c.rows("days").forEach {
                    Text(listOf(it.str("label"), it.str("type"), it.str("status"), it.str("reason"))
                        .filter { part -> part.isNotBlank() }.joinToString(" · "))
                }
            }
        }
        else -> {
            if (data.rows("archivedPlans").isEmpty()) Hint("No archived plans yet.")
            data.rows("archivedPlans").forEach { p ->
                var open by remember { mutableStateOf(false) }
                Link(p.str("name") + if (open) " −" else " +") { open = !open }
                if (open) PlanDetails(p)
            }
        }
    }
}

private val ranges = linkedMapOf("All time" to 0, "7 days" to 7, "30 days" to 30, "90 days" to 90)
private fun within(w: Obj, range: String) = ranges.getValue(range).let {
    it == 0 || w.date() > LocalDate.now().minusDays(it.toLong())
}

@Composable private fun SetList(sets: List<Obj>, unit: String) {
    Hint(sets.joinToString("    ") { display(it.getDouble("load")) + " " + unit + " × " + it.str("reps") })
}

@Composable fun ProgressLink(data: Obj, lift: Obj) {
    var open by remember { mutableStateOf(false) }
    Link("Exercise history") { open = true }
    if (!open) return
    Dialog(onDismissRequest = { open = false }) {
        Column(Modifier.verticalScroll(rememberScrollState())) {
            Panel {
                Heading(lift.str("name"))
                val options = if (lift.str("kind") == "assistance" || lift.str("unit") == "level")
                    listOf("Least support") else listOf("Strength estimate", "Heaviest weight", "Total lifted")
                var mode by remember { mutableStateOf(options.first()) }
                var period by remember { mutableStateOf("All time") }
                val sessions = data.rows("workouts").sortedBy { it.str("startedAt").ifBlank { it.str("completedAt") } }
                    .mapNotNull { w ->
                        val sets = w.rows("exercises").filter { matches(it, lift) }.flatMap { it.rows("sets") }
                        if (sets.isEmpty()) null else w to sets
                    }
                sessions.lastOrNull()?.let { (w, sets) ->
                    Text("Last session • " + w.date())
                    SetList(sets, lift.str("unit"))
                }
                Choices(mode, options) { mode = it }
                Choices(period, ranges.keys.toList()) { period = it }
                val points = sessions.filter { within(it.first, period) }.mapNotNull { (w, sets) ->
                    metric(sets, mode)?.let { Triple(w, sets, it) }
                }
                if (points.isEmpty()) Hint("No matching sets yet.")
                else {
                    var selected by remember(mode, period, points.size) { mutableIntStateOf(points.lastIndex) }
                    val (w, sets, value) = points[selected]
                    Heading(display(value) + " " + lift.str("unit") + if (mode == "Total lifted") " · reps" else "")
                    val values = points.map { it.third }
                    val bars = mode == "Total lifted"
                    Canvas(Modifier.fillMaxWidth().height(140.dp).padding(10.dp).pointerInput(values) {
                        detectTapGestures { selected = ((it.x / size.width) * values.lastIndex).roundToInt().coerceIn(values.indices) }
                    }) {
                        val low = if (bars) 0.0 else values.min()
                        val span = (values.max() - low).coerceAtLeast(.01)
                        fun point(i: Int) = Offset(if (values.size == 1) size.width/2 else size.width*i/values.lastIndex,
                            size.height * (1 - ((values[i] - low)/span).toFloat()))
                        values.indices.forEach { i ->
                            val p = point(i)
                            if (bars) drawLine(if (selected == i) blue else pale, Offset(p.x, size.height), p,
                                minOf(16.dp.toPx(), size.width/values.size*.75f))
                            else if (i > 0) drawLine(blue, point(i-1), p, 2.dp.toPx())
                            drawCircle(if (selected == i) orange else blue, 4.dp.toPx(), p)
                        }
                    }
                    Text(w.date().toString() + " • " + w.str("dayType"))
                    SetList(sets, lift.str("unit"))
                    Row {
                        if (selected > 0) Link("Earlier") { selected-- }
                        if (selected < points.lastIndex) Link("Later") { selected++ }
                    }
                }
                Link("Close") { open = false }
            }
        }
    }
}
