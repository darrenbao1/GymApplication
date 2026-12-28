package fyi.darnfel.gymtracker

import org.junit.Assert.*
import org.junit.Test

class HealthSourceTest {
    @Test fun onlyCombinedCanAggregateOtherApps() {
        assertEquals("com.garmin.android.apps.connectmobile", HealthSource.GARMIN.packageName)
        assertNull(HealthSource.COMBINED.packageName)
    }

    @Test fun unsignedAndLittleEndianMeasurements() {
        assertEquals(168, decodeBpm(byteArrayOf(0, 168.toByte())))
        assertEquals(260, decodeBpm(byteArrayOf(1, 4, 1)))
        assertEquals(87, decodeBpm(byteArrayOf(22, 87, 12, 3)))
    }

    @Test fun emptyTruncatedDetachedOrZeroReadingsAreNeverLive() {
        listOf(byteArrayOf(), byteArrayOf(0), byteArrayOf(1, 90), byteArrayOf(4, 80),
            byteArrayOf(0, 0)).forEach { assertNull(decodeBpm(it)) }
    }

    @Test fun garminRelayChecksVersionTimeAndContact() {
        fun sample(at: Int, bpm: Int) = mapOf("v" to 1, "at" to at, "bpm" to bpm)
        assertEquals(GarminSample(998, 84), parseGarminSample(sample(998,84), 1000, 995))
        assertEquals(GarminSample(999, null), parseGarminSample(sample(999,0), 1000, 998))
        assertNull(parseGarminSample(sample(980,72), 1000, 0))
        assertNull(parseGarminSample(sample(1005,72), 1000, 0))
        assertNull(parseGarminSample(sample(999,72), 1000, 999))
        assertNull(parseGarminSample(sample(998,72), 1000, 999))
        assertNull(parseGarminSample(sample(998,72) + ("v" to 2), 1000, 0))
        assertNull(parseGarminSample("invalid", 1000, 0))
    }
}
