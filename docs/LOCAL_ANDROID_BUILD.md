# Local Android Build & Export Guide

## Environment Verified

- **Android SDK (`ANDROID_HOME`)**: `C:\Users\kilam\AppData\Local\Android\Sdk`
- **Java**: JDK 17 (`java.exe`) & `adb.exe` available on PATH
- **Native Android projects present**:
  - `apps/customer/android` (`applicationId 'com.quickcut.customer'`, `versionCode 1`, `versionName "1.0.0"`)
  - `apps/staff/android` (`applicationId 'com.quickcut.staff'`, `versionCode 1`, `versionName "1.0.0"`)
  - `apps/owner/mobile/android` (`applicationId 'com.quickcut.owner'`, `versionCode 1`, `versionName "1.0.0"`)
  - `apps/admin/mobile/android` (`applicationId = 'com.quickcut.admin'`, `versionCode = 1`, `versionName = "1.0.0"`)

## Verified Expo Android Exports (`--max-workers 1`)

All four mobile applications export cleanly into Hermes bytecode (`.hbc`) bundles sequentially on an 8 GB RAM Windows laptop:

- **Customer** (`apps/customer`): 870 modules, `2.9MB` Hermes bundle
- **Staff** (`apps/staff`): 769 modules, `2.6MB` Hermes bundle
- **Owner Mobile** (`apps/owner/mobile`): 796 modules, `2.7MB` Hermes bundle
- **Admin Mobile** (`apps/admin/mobile`): 800 modules, `2.7MB` Hermes bundle

## Generating Local APKs / AABs

Run Gradle tasks **one app at a time** (never in parallel on 8 GB RAM):

```powershell
Set-Location "D:\my-first-website\hair cut app\apps\customer\android"
.\gradlew.bat assembleRelease   # or bundleRelease for AAB
```

Configure release keystore credentials in local `gradle.properties` outside git before generating signed release artifacts. Debug/release Gradle builds were not executed during this pass to avoid unconfigured release keystore errors and keep hardware load bounded.
