# Riddle Tiles

A daily riddle game: read the riddle, then tap the letter tiles to spell the answer.

- **Daily riddle** — everyone gets the same riddle each day (30 built-in riddles, rotating).
- **Letter tiles** — tap a tile to place it, tap a filled slot to send it back. Shuffle / Clear buttons included. Physical keyboard works too.
- **Hint button** — 3 hints per riddle: the first shows a text clue, the next ones reveal letters.
- **Streak counter** — solve the daily riddle on consecutive days to grow your 🔥 streak (best streak is tracked). Miss a day and it resets.
- **Bonus riddle** — play extra random riddles any time; they don't affect your streak.

Progress is stored on-device in `localStorage`.

## Project layout

```
www/                 the game (plain HTML/CSS/JS, no build step)
  riddles.js         the 30 riddles — edit/add here
android/             Capacitor Android project
capacitor.config.json
.github/workflows/android-aab.yml   builds the .aab
```

## Run locally

Open `www/index.html` in a browser, or `npm run serve`.

## Android (Capacitor)

Requires Node 24+, JDK 21, Android SDK.

```
npm install
npx cap sync android      # copy www/ into the Android project
npx cap open android      # open in Android Studio
```

## Downloading the AAB from GitHub Actions

Every push (or a manual run via **Actions → Build Android AAB → Run workflow**) builds a release AAB.
Open the finished run and download the `riddletiles-aab-N` artifact at the bottom of the page (it's a zip containing `app-release.aab`).

### Signing (needed for Google Play)

Without secrets the AAB is **unsigned**. To sign it, create a keystore once:

```
keytool -genkey -v -keystore release.keystore -alias riddletiles -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 release.keystore   # macOS: base64 -i release.keystore
```

Then add these repository secrets (Settings → Secrets and variables → Actions):

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | the base64 output above |
| `ANDROID_KEYSTORE_PASSWORD` | keystore password |
| `ANDROID_KEY_ALIAS` | `riddletiles` (or your alias) |
| `ANDROID_KEY_PASSWORD` | key password |

Keep the keystore file safe and out of git — you need the same key for every Play Store update.
The workflow sets `versionCode` to the run number so each build can be uploaded.
