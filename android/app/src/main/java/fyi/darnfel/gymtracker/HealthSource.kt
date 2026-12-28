package fyi.darnfel.gymtracker

enum class HealthSource(val title: String, val detail: String, val packageName: String?) {
    GARMIN("Garmin Connect only", "Only Garmin records in Health Connect. Sync your watch in Garmin Connect first.", "com.garmin.android.apps.connectmobile"),
    COMBINED("Health Connect", "Combined totals from your prioritized sources, including phone steps where available.", null)
}

// Bluetooth SIG Heart Rate Measurement. Flags indicate little-endian UINT8/16
// and whether a supported skin-contact sensor reports contact.
fun decodeBpm(packet: ByteArray): Int? {
    if (packet.size < 2) return null
    val flags = packet[0].toInt()
    if (flags and 6 == 4) return null
    val low = packet[1].toInt() and 255
    val bpm = if (flags and 1 == 0) low else {
        if (packet.size < 3) return null
        low or ((packet[2].toInt() and 255) shl 8)
    }
    return bpm.takeIf { it > 0 }
}

data class GarminSample(val second: Long, val bpm: Int?)

// Garmin Connect can queue transfers. Suppress stale, repeated and out-of-order packets.
fun parseGarminSample(message: Any?, now: Long, previous: Long): GarminSample? {
    val fields = message as? Map<*, *> ?: return null
    if (fields["v"] != 1) return null
    val second = (fields["at"] as? Number)?.toLong() ?: return null
    if (second <= previous || second !in (now - 8)..(now + 3)) return null
    val bpm = fields["bpm"] as? Int ?: return null
    if (bpm !in 0..65535) return null
    return GarminSample(second, bpm.takeIf { it > 0 })
}
