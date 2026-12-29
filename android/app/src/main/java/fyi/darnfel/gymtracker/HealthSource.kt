package fyi.darnfel.gymtracker

enum class HealthSource(val title: String, val detail: String, val packageName: String?) {
    GARMIN("Garmin Connect only", "Only Garmin records in Health Connect. Sync your watch in Garmin Connect first.", "com.garmin.android.apps.connectmobile"),
    COMBINED("Health Connect", "Combined totals from your prioritized sources, including phone steps where available.", null)
}
