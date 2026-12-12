# Android on Windows

Use a compatible Android Studio SDK and the JDK required by the generated Gradle wrapper. Configure ANDROID_HOME and JAVA_HOME. Run npm ci and npm run build:shared from the root. Choose one project folder among apps/customer, apps/staff, apps/owner/mobile and apps/admin/mobile. Check the matching com.quickcut package suffix, icon, splash, permissions and version code. All four default to version 1.0.0 and code 1. Check existing release tracks before assigning a higher code.

Run these commands in the chosen app. Inspect generated native files before signing. Keep only one Gradle worker on the 8 GB machine.

```powershell
npx expo export --platform android --max-workers 1
npx expo prebuild --platform android --no-install
Set-Location android
.\gradlew.bat assembleDebug --max-workers=1 --no-daemon
.\gradlew.bat bundleRelease --max-workers=1 --no-daemon
```

Inspect app/build/outputs/apk/debug and app/build/outputs/bundle/release. A release bundle needs a separately approved secure signing configuration. Never distribute a debug-signed release. No production signing, APK, AAB or store upload was performed.
