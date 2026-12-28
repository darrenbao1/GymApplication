package fyi.darnfel.gymtracker

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import kotlin.math.round

@Composable fun Workout(a: Account, data: Obj) {
    val plan = data.optJSONObject("activePlan")
    val cycle = data.activeCycle()
    val draft = data.optJSONObject("draft")
    if (plan == null) {
        Banner("Your first workout", "Build a plan to get started.")
        Action("Choose your lifts") { a.tab = 0 }
        return
    }
    if (cycle == null) {
        Action("Start first cycle", !a.busy) {
            a.send(obj("action" to "init-cycle", "planId" to plan.str("id")))
        }
        return
    }
    if (draft != null) {
        key(draft.str("id")) { Session(a, data, draft) }
        return
    }
    val days = cycle.rows("days")
    val next = days.firstOrNull { it.str("status") == "pending" }
    val rest = next != null && next.str("scheduledOn") > LocalDate.now().toString()
    Banner(if (rest) "Rest today" else next?.str("type") ?: "Cycle complete",
        plan.str("name") + " • Cycle " + cycle.str("number"))
    days.sortedBy { it != next }.forEach { slot ->
        val i = slot.getInt("dayIndex")
        val status = slot.str("status")
        Panel {
            Heading(slot.str("label") + " • " + slot.str("type"))
            Hint(listOf(slot.str("scheduledOn"), status, slot.str("reason")).filter { it.isNotBlank() }.joinToString(" • "))
            if (status != "rest" && status != "completed") {
                Hint(plan.rows("days")[i].rows("exercises").joinToString(" · ") { it.str("name") })
                Action(if (slot == next && !rest) "Start workout" else "Train this day", !a.busy) {
                    a.send(obj("action" to "start-workout", "planId" to plan.str("id"),
                        "expectedVersion" to plan.getInt("version"), "dayIndex" to i,
                        "cycleId" to cycle.str("id"), "expectedCycleVersion" to cycle.getInt("version")))
                }
                if (status == "pending") {
                    var skip by remember(slot.str("id")) { mutableStateOf(false) }
                    if (!skip) Link("Skip this workout") { skip = true }
                    else {
                        var reason by remember { mutableStateOf("") }
                        Field("Optional reason", reason) { reason = it.take(200) }
                        Row {
                            Link("Skip") {
                                a.send(obj("action" to "skip-cycle-day", "cycleId" to cycle.str("id"),
                                    "expectedVersion" to cycle.getInt("version"), "dayId" to slot.str("id"),
                                    "reason" to reason.trim()))
                            }
                            Link("Cancel") { skip = false }
                        }
                    }
                }
            }
        }
    }
    Confirm("Next cycle", "Skip remaining workouts and start a new cycle?") {
        a.send(obj("action" to "next-cycle", "cycleId" to cycle.str("id"),
            "expectedVersion" to cycle.getInt("version")))
    }
}

@Composable private fun Session(a: Account, data: Obj, draft: Obj) {
    val lifts = draft.rows("exercises")
    val sets = lifts.flatMap { it.rows("sets") }
    val done = sets.count { it.getBoolean("done") }
    Banner(draft.str("dayType"), draft.str("dayLabel") + " • $done of ${sets.size} sets")
    if (!a.alarms.enabled || !a.alarms.exact) Link("Check alarm permissions in Profile") { a.tab = 4 }
    lifts.forEachIndexed { i, e ->
        fun change(completed: Int = -1, edit: (org.json.JSONArray) -> Unit) {
            val updated = e.copyJson()
            edit(updated.getJSONArray("sets"))
            a.edit(lifts.toMutableList().apply { set(i, updated) }, updated.takeIf { completed >= 0 }, completed)
        }
        Panel {
            Heading(e.str("name"))
            ProgressLink(data, e)
            Hint((if (e.str("kind") == "assistance") "Support" else "Weight") + " • " +
                e.str("unit") + "    /    Reps    /    Done")
            val rows = e.rows("sets")
            rows.forEachIndexed { j, s ->
                val checked = s.getBoolean("done")
                Row(Modifier.fillMaxWidth().background(if (checked) mint else pale, RoundedCornerShape(14.dp)),
                    verticalAlignment = Alignment.CenterVertically) {
                    fun update(field: String, value: Number) = change { it.getJSONObject(j).put(field, value) }
                    val load = s.getDouble("load")
                    val reps = s.getInt("reps")
                    val step = e.getDouble("step")
                    Step(Modifier.weight(1.22f), display(load), "Load", e.str("unit") == "level", 0.0, 100000.0,
                        { update("load", it) }) {
                        update("load", (round((load + it * step) * 100) / 100).coerceIn(0.0,100000.0))
                    }
                    Step(Modifier.weight(1f), reps.toString(), "Reps", true, 1.0, 999.0,
                        { update("reps", it.toInt()) }) { update("reps", (reps + it).coerceIn(1,999)) }
                    IconToggleButton(checked, { value ->
                        change(if (value) j else -1) { it.getJSONObject(j).put("done", value) }
                    }, enabled = !a.busy || a.syncing) {
                        Icon(Icons.Default.Check, "Set ${j+1} complete", tint = if (checked) blue else ink.copy(alpha=.4f))
                    }
                }
            }
            Row {
                if (rows.size < 30) Link("+ Add set") { change { it.put(rows.last().copyJson().put("done", false)) } }
                if (rows.size > 1) Link("Remove last") { change { it.remove(rows.lastIndex) } }
            }
        }
    }
    fun send(action: String) {
        if (a.busy) { a.notice = "Syncing. Try again when it finishes."; return }
        a.send(obj("action" to action, "draftId" to draft.str("id"),
            "expectedVersion" to draft.getInt("version"))) {
            if (action == "finish-workout") a.tab = 2
        }
    }
    if (done == sets.size) Action("Finish workout", !a.busy) { send("finish-workout") }
    else if (done > 0) Confirm("Finish workout", "Save only the $done completed sets?") { send("finish-workout") }
    else Hint("Complete at least one set to finish.")
    Confirm("Discard workout", "Delete this draft and all its sets?") { send("discard-draft") }
}

@Composable private fun Step(modifier: Modifier, value: String, label: String, whole: Boolean, min: Double,
    max: Double, set: (Double) -> Unit, adjust: (Int) -> Unit) {
    var editing by remember { mutableStateOf(false) }
    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceEvenly) {
        Text("−", Modifier.clickable { adjust(-1) }.padding(horizontal=7.dp, vertical=14.dp))
        Text(value, Modifier.clickable { editing = true }.padding(vertical = 12.dp), color = blue)
        Text("+", Modifier.clickable { adjust(1) }.padding(horizontal=7.dp, vertical=14.dp))
    }
    if (editing) {
        var text by remember { mutableStateOf(value) }
        AlertDialog(onDismissRequest = { editing = false }, text = { Field(label, text) { text = it } },
            confirmButton = { Action("Apply", valid(text, min, max, whole)) { set(text.toDouble()); editing = false } },
            dismissButton = { Link("Cancel") { editing = false } })
    }
}
