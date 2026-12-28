# GymTracker for the original Garmin Venu

This foreground Connect IQ watch app samples the wrist sensor. Every three seconds at most it sends the current reading and a timestamp through Garmin Connect to GymTracker on Android. It sends no workout history. Exit the watch app to stop transmission. The Android receiver only listens on the live screen and clears its in-memory readings when disconnected or backgrounded. This does not use Garmin Health enterprise services or the personal cloud API.

## Build and install

1. Install [Garmin Connect IQ SDK Manager](https://developer.garmin.com/connect-iq/sdk/) on the PC. Sign in and download the original **Venu** device profile under Devices. Install a Connect IQ SDK and Java if not already available.
2. Use a private Connect IQ developer signing key in DER format outside the repository. On this workstation the local build uses the existing key in the user's .garmin-gymtracker directory. Keep that key for updates.
3. From the repository root, run `./garmin/build.ps1` in PowerShell. Optional arguments are `-Sdk` and `-Key`. Only use the resulting device-targeted `garmin/build/GymTracker.prg` after a successful build.
4. Connect the Venu to the PC with a USB data cable. Copy the PRG to the watch's GARMIN/APPS folder, eject and disconnect. The app is sideloaded and not published in the Connect IQ Store.

## Check the connection

Pair the watch with Garmin Connect on Android and sync to align the clocks. Install the matching GymTracker Android app (0.4 or newer), open the red heart, tap **Find Garmin watches** and select the Venu. Launch **GymTracker** on the watch. Allow the sensor to settle and compare both screens. “Sent” means the watch handed off a message. Confirm reception on the phone.

If no reading arrives, verify that Garmin Connect is running, the phone and watch have synced, and the companion is open. The phone rejects duplicate, out-of-order or stale samples. Zero represents no valid reading. Closing the watch app should clear the phone reading after about ten seconds. Clear the session with **Disconnect**. The Forerunner 265 can use the standard Bluetooth broadcast instead.

Keep the manifest ID in sync with the Android GarminLink constant. Messages are dictionaries containing integer v (1), at (Unix seconds), and bpm (0 when missing).
