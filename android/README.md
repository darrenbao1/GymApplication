# GymTracker for Android

Open this directory as a standalone Android Studio project. The Kotlin and Jetpack Compose app targets Android 15 and supports Android 9 or later. The repository root remains the Next.js application. Its Docker build excludes this directory. There is no Android release job or change to web deployments.

## Test on a phone

1. Install the signed test APK on your phone. With USB debugging enabled, you can use `adb install -r GymTracker.apk`. For a file transfer, open the APK in Files and allow that app to install it if Android prompts you.
2. Select **Train on this phone**. Local data stays on this installation, separate from Google accounts. Uninstalling removes it.
3. Allow notifications. Open **Profile** and choose **Allow precise alarms** if shown. Enable **Alarms & reminders** for GymTracker and return to the app.
4. Check alarm volume, tap **Test alarm in 10 seconds** and lock the phone. Expect a sound and vibration. Tap the notification to return to Workout.
5. In **Plan**, create a plan, give it a name and add a lift. Leave the defaults of three sets and 120 seconds. Save the exercise and plan. In **Workout**, start the session and check off the first set. Lock the phone and verify the alert after two minutes.
6. Check the second set, extend the timer by 30 seconds, then uncheck the set. The alarm should cancel. Complete all sets and finish. Check **History** and exercise progress, then reopen the app to check persistence.

The alarm uses the Android alarm clock service. Android may display a next-alarm indicator. Without exact scheduling access the app uses an inexact alarm that can arrive late. The Rest complete channel uses the system alarm tone, with a 15-second notification timeout. Check the channel’s sound, vibration, device volume and Do Not Disturb rules if it stays silent. Force-stopping the app can cancel alarms. The timer is local to this device and is independent of browser notifications.

## Google accounts

The app sends a Google ID token to Better Auth on `https://app.darnfel.fyi` and uses the resulting session cookie for `/api/training`. Signed-in edits affect the live account. Use local mode for isolated testing.

- In the same Google Cloud project as the web OAuth client, register an Android OAuth client for `fyi.darnfel.gymtracker` and the signing certificate SHA-1 shown by `gradlew.bat :app:signingReport`. Each signing key needs its own registration.
- Put `googleWebClientId=YOUR_WEB_CLIENT_ID.apps.googleusercontent.com` in the ignored `android/local.properties`. Use the web client ID the server accepts. Never bundle a client secret.
- Rebuild after changing the web client ID. Registering the matching Android signing key alone does not require rebuilding.

Signed-in workouts need connectivity to start, finish or discard. During an open workout, set edits persist locally and retry on resume or **Sync edits**. A conflicting server version leaves your edits on this phone. **Profile → Reload server copy** discards them after confirmation. Local mode works offline throughout and has no automatic migration into an account.

## Build and test

Use JDK 17 and Android SDK platform 36 with build tools 35.0.0. From this directory on Windows run

```powershell
.\gradlew.bat :app:testDebugUnitTest :app:assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

On macOS or Linux use `sh gradlew` in place of `.\gradlew.bat`. A build without a configured web client ID supports local mode. The bundled exercise catalog is a snapshot of `src/lib/exercises.ts`. Signed-in users receive the live catalog.

## Private daily health (0.7)

Open **Profile → MyFitnessPal nutrition**. In [MyFitnessPal](https://support.myfitnesspal.com/hc/en-us/articles/10553948248973-How-to-link-Health-Connect-with-MyFitnessPal-and-fix-syncing-problems), link **Apps & Devices → Health Connect** and allow nutrition writes. Grant GymTracker permission to read nutrition. Log a meal after linking, open MyFitnessPal to sync and tap **Refresh nutrition** in GymTracker. Use the arrows or date picker to see today and the previous 29 days.

The phone reads daily calories, protein, fat and carbs from Health Connect records written by `com.myfitnesspal.android`. It uses local calendar days and shows a dash for missing values. The source is independent of the Garmin setting. Nutrition follows the phone's Health Connect profile. GymTracker does not store a copy, request MyFitnessPal credentials or upload nutrition to the server.

Open **Profile → Log weight & view trend** to save one weight per date, change units, review the last 14 days, edit an earlier entry or delete it. Weight stays on this phone, separated by GymTracker account and local mode. Clearing app data or uninstalling deletes the log. Neither weight nor nutrition is shared with groups.

## Social groups

Use **Social → Friends** to connect both signed-in accounts. Open **Social → Groups**, create a private group and invite an accepted friend. The recipient can join or decline in Groups. The host manages invitations and membership. Removing a friendship leaves group membership unchanged. Leave or remove a member separately to stop group access.

Each person chooses a source and grants Health Connect access under Friends. In the group overview, enable steps and/or sleep and tap **Sync to this group**. Sync is manual and includes up to 28 days per tap, including today. Missing samples preserve prior values. Disabling a metric deletes its group history and related achievements. All current and future members can see shared group data. Leaving deletes your membership, history, posts and reactions. Deleting a group removes all of its contents.

**Compare** shows daily totals, daily averages and average complete seven-day totals for up to a year of accumulated history. Tap a chart point or use the arrows. The **Activity** tab shows seven-day insights and the 30 most recent posts. Syncing 10,000-step days creates achievements. Workout sharing requires confirmation and posts only the workout type and day label. Send encouragement, react or tap the same reaction again to remove it.

[Stitch social designs](https://stitch.google.com/projects/12102186430013833070) cover groups, privacy, comparisons, creation and activity. Deploy all three social migrations with the API before installing Android 0.5. The friends route returns the `X-GymTracker-Social: groups-v1` response header on this release.

## Friends and Health Connect

The Android app uses the authenticated `/api/friends` route. The backend and its additive `20261228000000_android_friends` migration must be deployed before requests and sharing work. No web screens or additional Google OAuth scopes are required.

1. In **Friends**, choose **Read my totals**. Grant read access for steps, sleep or both. You can preview these in local mode. No background access or health writes are requested.
2. With a Google account, select **Add friend** and enter the exact Gmail address of another GymTracker user. Your name and address appear in their incoming requests. No email is sent. To withdraw a pending request, enter the same address and choose **Withdraw request for this address**.
3. The recipient opens **Friends** or taps **Refresh** and accepts or declines. Both people can open the other's profile after acceptance. Each controls whether their own numbers are shared.
4. **Share my totals** publishes the displayed snapshot to accepted friends for 24 hours, including anyone accepted during that period. The server retains only the latest snapshot until replaced or deleted. **Stop sharing** deletes it. **Remove friend** revokes access for that pair on the next server read. Revoking Android read permission alone does not delete a previously shared snapshot.

Steps cover local midnight to the time of reading. Sleep is Health Connect's aggregate sleep session duration from yesterday at noon until the earlier of now or today at noon, in the phone's time zone. It can include naps. Missing values appear as a dash. Sync the watch and its companion app before refreshing. No raw sessions, activity routes, stages or heart rate are uploaded.

Use two test accounts to verify the full flow. Before acceptance neither account should see the other's totals. After acceptance, check that sharing works independently in each direction, then stop sharing and refresh the other profile. Use synthetic data for tests. Historical comparisons are outside this version.

[Stitch design project](https://stitch.google.com/projects/16817441295157085964) includes the friends list, request form and profile. The app asks for confirmation on each share in place of the concept's continuous sharing toggle.

## Steps and sleep sources

In **Social → Friends → My health totals**, choose a source before the first read. GymTracker remembers it on this phone separately for local mode and each signed-in account. Changing sources clears the preview and leaves previously shared updates unchanged.

- **Garmin Connect only** restricts both aggregates to Health Connect records written by Garmin Connect. Enable sharing in Garmin Connect on Android 14 or later and sync the watch before refreshing. Missing records stay blank. Watch totals may differ due to sync timing and reporting windows.
- **Health Connect** uses Android's combined, prioritized totals. Neither mode needs Garmin API credentials.
