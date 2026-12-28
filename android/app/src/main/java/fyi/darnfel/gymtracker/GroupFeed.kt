package fyi.darnfel.gymtracker

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import java.time.*
import java.time.format.DateTimeFormatter

@Composable fun GroupFeed(a: Account, g: Obj, compare: () -> Unit) {
    val members = g.rows("members").filter { it.optBoolean("joined") }.associateBy { it.str("id") }
    val today = LocalDate.now()
    val start = today.minusDays(6)
    val lines = members.values.map { series(it.rows("days"), "steps", start, today) }
    val nights = members.values.flatMap { series(it.rows("days"), "sleepMinutes", start, today) }
    Panel {
        Heading("Weekly insights")
        Hint("Last 7 days · Shared data only")
        val steps = lines.flatten().filterNotNull()
        if (steps.isNotEmpty()) {
            Heading("%,d steps together".format(steps.sum()))
            val best = (0..6).maxBy { i -> lines.sumOf { it[i] ?: 0 } }
            if (steps.sum() > 0) Hint("Most active day · " + start.plusDays(best.toLong()).format(DateTimeFormatter.ofPattern("EEE d MMM")))
        }
        mean(nights)?.let { Hint("Average sleep · ${it / 60}h ${it % 60}m across ${nights.count { n -> n != null }} reported nights") }
        if (steps.isEmpty() && mean(nights) == null) Hint("Sync steps or sleep to see your first group insights.")
        Link("Compare daily totals") { compare() }
    }
    Panel {
        Heading("Cheer your group on")
        var message by remember { mutableStateOf("") }
        Field("Write an encouragement", message) { message = it.take(180) }
        Action("Post to group", !a.busy && message.isNotBlank()) {
            a.group(g, "cheer", "body" to message.trim()) { message = "" }
        }
        val workout = a.data?.rows("workouts")?.maxByOrNull { it.str("completedAt") }
        if (workout != null) {
            val label = workout.str("dayType") + " · " + workout.str("dayLabel")
            Hint("Latest workout · $label")
            Confirm("Share workout", "Post “Completed $label” to this group? Sets and weights stay private.") {
                a.group(g, "workout", "workoutId" to workout.str("id"))
            }
        } else Hint("Complete a workout to share it here.")
        Hint("Current and future members can see group posts.")
    }
    Heading("Recent activity")
    val posts = g.rows("posts")
    if (posts.isEmpty()) Hint("Start the conversation or sync a 10,000-step day to earn an achievement.")
    posts.forEach { p ->
        key(p.str("id")) {
            val author = members[p.str("author")]
            val mine = author?.optBoolean("self") == true
            val reactions = p.rows("reactions")
            val time = Instant.parse(p.str("createdAt")).atZone(ZoneId.systemDefault())
            Panel {
                Text(if (mine) "You" else author?.str("name").orEmpty(), color = blue)
                Hint(p.str("kind") + " · " + time.format(DateTimeFormatter.ofPattern("d MMM, HH:mm")))
                Text(p.str("body"))
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    listOf("❤️", "🔥", "💪", "👏").forEach { emoji ->
                        val matching = reactions.filter { it.str("emoji") == emoji }
                        val active = matching.any { members[it.str("member")]?.optBoolean("self") == true }
                        FilterChip(active, {
                            a.group(g, "react", "postId" to p.str("id"), "emoji" to if (active) null else emoji)
                        }, { Text(if (matching.isEmpty()) emoji else "$emoji ${matching.size}") }, enabled = !a.busy)
                    }
                }
                if (mine && p.str("kind") != "Achievement") Confirm("Delete post", "Delete this post and reactions?") {
                    a.group(g, "unpost", "postId" to p.str("id"))
                }
            }
        }
    }
}
