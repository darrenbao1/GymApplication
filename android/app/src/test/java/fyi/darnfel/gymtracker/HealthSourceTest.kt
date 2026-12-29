package fyi.darnfel.gymtracker

import org.junit.Assert.*
import org.junit.Test

class HealthSourceTest {
    @Test fun onlyCombinedCanAggregateOtherApps() {
        assertEquals("com.garmin.android.apps.connectmobile", HealthSource.GARMIN.packageName)
        assertNull(HealthSource.COMBINED.packageName)
    }
}
