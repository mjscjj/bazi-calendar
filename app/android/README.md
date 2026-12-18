# Flow Day Android shell

Capacitor 9.2.0 loads the live HTTPS site selected by the Android build flavor. The local `www/index.html` is the Capacitor scaffold.

| Flavor | App | Package ID | Site |
| --- | --- | --- | --- |
| `us` | Flow Day | `zone.mindflow.flowday` | https://flowday.mindflow.zone/ |
| `sg` | Flow Day 中文 | `zone.mindflow.flowday.cn` | https://flowday-sg.mindflow.zone/ |

## Set up release signing

Obtain the existing `flow-day-release.p12` and its passwords from the release owner. Create a private `keystore.properties` at the project root, beside `package.json`. Use the absolute path to your local P12 and replace both password placeholders with the actual values.

```properties
storeFile=/absolute/private/path/flow-day-release.p12
storePassword=REPLACE_WITH_STORE_PASSWORD
keyAlias=flow-day-release
keyPassword=REPLACE_WITH_KEY_PASSWORD
```

The existing PKCS12 key uses the same value for both passwords. Protect the properties file and P12 with `chmod 600` and keep both outside version control. To keep the properties file elsewhere, set `FLOWDAY_KEYSTORE_PROPERTIES` to its absolute path. For an update that installs over an existing release, retain the package ID and signing key and increase `versionCode` in `android/app/build.gradle`.

## Build both APKs

Use Node.js 24 or later, JDK 21, Android SDK Platform 37, Android SDK Build-Tools 36.0.0 and Platform-Tools. Set `JAVA_HOME` and `ANDROID_HOME` for your machine, then run these commands from the project root.

```sh
npm ci
node assets/generate.mjs
npx cap sync android
(cd android && ./gradlew assembleUsRelease assembleSgRelease)
```

The asset script regenerates the launcher and splash PNGs from `assets/flow-day-sticker.png`. The launcher adaptive background is `#FEBB02`, and the splash background is `#FBF4EA`.

The US settings are in `capacitor.config.json`. The Singapore flavor supplies its own `android/app/src/sg/assets/capacitor.config.json` and app label. Find the signed APKs under `android/app/build/outputs/apk/{us,sg}/release/`.

## Google sign-in

The Google button uses Android Credential Manager via the local Capacitor plugin `FlowDayGoogle`. Both flavors request ID tokens for the same Web client ID as the server. Google Auth Platform must have one Android client for each application ID and release SHA-1 (for Play distribution, register the Play app signing certificate too). Debug signatures do not match release clients. Verify with `apksigner verify --print-certs` and use a device with Google Play services. Test cancel, retry, and signing in with an existing web account. Email login remains available independently.
