package fyi.darnfel.gymtracker

import org.json.JSONArray
import org.json.JSONObject
import java.time.*
import java.time.temporal.TemporalAdjusters
import java.util.UUID

typealias Obj = JSONObject
fun obj(vararg fields: Pair<String, Any?>) = Obj().apply {
    fields.forEach { (key, value) -> put(key, value ?: Obj.NULL) }
}
fun Obj.rows(key: String): List<Obj> = optJSONArray(key)?.let { a ->
    List(a.length()) { a.getJSONObject(it) }
}.orEmpty()
fun Obj.str(key: String) = if (isNull(key)) "" else get(key).toString()
fun Obj.copyJson() = Obj(toString())
fun uid() = UUID.randomUUID().toString()
fun Obj.activeCycle() = rows("cycles").firstOrNull { it.isNull("closedAt") }
fun Obj.prepend(key: String, value: Obj) = put(key, JSONArray(listOf(value) + rows(key)))
fun Obj.endTime() = optJSONObject("phoneRest")?.optLong("end") ?: 0L
fun Obj.allDone() = rows("exercises").all { e -> e.rows("sets").all { it.getBoolean("done") } }
fun Obj.bump() = put("version", getInt("version") + 1)
fun Obj.date() = Instant.parse(str("startedAt").ifEmpty { str("completedAt") })
    .atZone(ZoneId.systemDefault()).toLocalDate()
fun dayName(index: Int, size: Int) = if (size == 7) DayOfWeek.of(index + 1).name.lowercase()
    .replaceFirstChar { it.uppercase() } else "Day " + (index + 1)

fun fresh(catalog: String) = obj("profile" to obj("unit" to "kg", "step" to 2.5, "goal" to "muscle"),
    "exercises" to JSONArray(catalog), "workouts" to JSONArray(), "cycles" to JSONArray())

private fun Obj.newCycle(plan: Obj, previous: Obj? = null, explicit: Boolean = false) {
    val today = LocalDate.now()
    val days = plan.rows("days")
    val weekly = days.size == 7
    val monday = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
    val hasUpcoming = days.indices.any { i ->
        i >= today.dayOfWeek.value - 1 && days[i].rows("exercises").isNotEmpty()
    }
    val start = if (!weekly) today else if (explicit) monday else if (previous == null) {
        if (hasUpcoming) monday else monday.plusWeeks(1)
    } else
        maxOf(monday, LocalDate.parse(previous.str("startDate")).plusWeeks(1))
    val slots = days.mapIndexed { i, d ->
        val date = start.plusDays(i.toLong())
        val status = when {
            d.rows("exercises").isEmpty() -> "rest"
            weekly && previous == null && date < today -> "outside"
            else -> "pending"
        }
        obj("id" to uid(), "dayIndex" to i, "label" to dayName(i, days.size),
            "type" to d.str("type"), "status" to status, "scheduledOn" to if (weekly) date.toString() else null)
    }
    prepend("cycles", obj("id" to uid(), "planId" to plan.str("id"), "version" to 1,
        "number" to ((rows("cycles").firstOrNull { it.str("planId") == plan.str("id") }?.optInt("number") ?: 0) + 1), "startDate" to start.toString(),
        "days" to JSONArray(slots)))
}

// Device-only accounts never write to the network. Keep the same command names and
// snapshots as /api/training so screens and validation work identically offline.
fun localCommand(data: Obj, cmd: Obj): Obj {
    val state = data.copyJson()
    val plan = state.optJSONObject("activePlan")
    val cycle = state.activeCycle()
    val draft = state.optJSONObject("draft")
    val now = Instant.now()
    val action = cmd.str("action")
    fun advance() {
        cycle!!.put("closedAt", now.toString())
        state.newCycle(plan!!, cycle, action == "next-cycle")
    }
    fun resolve(id: String, status: String) {
        cycle!!.rows("days").first { it.str("id") == id }
            .put("status", status).put("reason", cmd.str("reason"))
        cycle.bump()
        if (cycle.rows("days").none { it.str("status") == "pending" }) advance()
    }
    when (action) {
        "save-profile" -> state.put("profile", cmd.getJSONObject("profile"))
        "create-exercise" -> {
            require(state.rows("exercises").none { it.str("name").equals(cmd.str("name"), true) }) {
                "Exercise already exists"
            }
            state.prepend("exercises", obj("name" to cmd.str("name"), "id" to uid(),
                "custom" to true, "group" to cmd.optString("group", "Custom exercise")))
        }
        "save-plan" -> {
            require(draft == null) { "Finish your workout first" }
            val editing = !cmd.isNull("planId")
            val updated = obj("name" to cmd.str("name"), "days" to cmd.getJSONArray("days"),
                "id" to if (editing) plan!!.str("id") else uid(), "version" to if (editing) plan!!.getInt("version")+1 else 1,
                "createdAt" to if (editing) plan!!.str("createdAt") else now.toString())
            if (!editing && plan != null) state.prepend("archivedPlans", plan.put("archivedAt", now.toString()))
            state.put("activePlan", updated)
            fun pattern(p: Obj) = p.rows("days").map { it.rows("exercises").isEmpty() }
            if (editing && cycle != null && pattern(plan!!) == pattern(updated)) {
                cycle.rows("days").forEachIndexed { i, slot ->
                    if (slot.str("status") == "pending") slot.put("type", updated.rows("days")[i].str("type"))
                }
                cycle.bump()
            } else {
                cycle?.put("closedAt", now.toString())
                state.newCycle(updated)
            }
        }
        "init-cycle" -> if (cycle == null) state.newCycle(plan!!)
        "skip-cycle-day" -> resolve(cmd.str("dayId"), "skipped")
        "next-cycle" -> {
            cycle!!.rows("days").filter { it.str("status") == "pending" }.forEach {
                it.put("status", "skipped").put("reason", "Next cycle")
            }
            advance()
        }
        "start-workout" -> {
            val index = cmd.getInt("dayIndex")
            val slot = cycle!!.rows("days")[index]
            val lifts = plan!!.rows("days")[index].rows("exercises").map { e ->
                e.copyJson().put("sets", JSONArray(List(e.getInt("sets")) {
                    obj("load" to e.getDouble("load"), "reps" to e.getInt("reps"), "done" to false)
                }))
            }
            state.put("draft", obj("id" to uid(), "planName" to plan.str("name"), "planId" to plan.str("id"),
                "cycleId" to cycle.str("id"), "cycleDayId" to slot.str("id"), "dayIndex" to index,
                "dayLabel" to slot.str("label"), "dayType" to slot.str("type"), "startedAt" to now.toString(),
                "exercises" to JSONArray(lifts), "version" to 1))
        }
        "save-draft" -> draft!!.put("exercises", cmd.getJSONArray("exercises")).bump()
        "discard-draft", "finish-workout" -> {
            if (action == "finish-workout") {
                val completed = draft!!.rows("exercises").mapNotNull { e ->
                    val sets = e.rows("sets").filter { it.getBoolean("done") }
                    if (sets.isEmpty()) null else e.put("sets", JSONArray(sets))
                }
                require(completed.isNotEmpty()) { "Complete at least one set" }
                val finish = Instant.parse(cmd.str("finishedAt").ifEmpty { now.toString() })
                state.prepend("workouts", draft.put("exercises", JSONArray(completed))
                    .put("completedAt", finish.toString()).put("durationSeconds",
                        Duration.between(Instant.parse(draft.str("startedAt")), finish).seconds.coerceAtLeast(0)))
                resolve(draft.str("cycleDayId"), "completed")
            }
            state.remove("draft")
        }
        else -> error("Unknown workout command")
    }
    return state
}
