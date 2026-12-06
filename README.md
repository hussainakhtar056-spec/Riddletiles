# Riddle Tiles

A daily riddle game: read the riddle, then tap the letter tiles to spell the answer.

- **Daily riddle** — everyone gets the same riddle each day: 365 built-in riddles, one for every day of the year (Jan 1 = riddle 1).
- **Letter tiles** — tap a tile to place it, tap a filled slot to send it back. Shuffle / Clear buttons included. Physical keyboard works too.
- **Hint button** — 3 hints per riddle: the first shows a text clue, the next ones reveal letters.
- **Streak counter** — solve the daily riddle on consecutive days to grow your 🔥 streak (best streak is tracked). Miss a day and it resets.
- **Bonus riddle** — play extra random riddles any time; they don't affect your streak.

Progress is stored on-device in `localStorage`.

## Ads (Google AdMob)

The Android app shows a banner at the bottom and an interstitial every 3rd bonus riddle, using
[@capacitor-community/admob](https://github.com/capacitor-community/admob). On launch it first asks Google's
consent popup (UMP) where the law requires it (EEA/UK/Switzerland etc.); ads load only once Google says they may.
A "Privacy settings" link appears in the footer for users who must be able to change their choice. In a desktop browser ads are off.

**Currently using Google's TEST IDs.** Before release:

1. In AdMob, create the app and two ad units (Banner, Interstitial).
2. `android/app/src/main/res/values/strings.xml` → set `admob_app_id` to your App ID (`ca-app-pub-…~…`).
3. `www/ads.js` → set `BANNER_ID` and `INTERSTITIAL_ID` to your ad unit IDs (`ca-app-pub-…/…`) and `TESTING = false`.
4. AdMob → Privacy & messaging → create a **GDPR** message (and a US states message), and publish it — this is the consent popup.

Never tap your own live ads; keep `TESTING = true` while developing.

## Project layout

```
www/                 the game (plain HTML/CSS/JS, no build step)
  riddles.js         the 365 riddles (one per day of the year) — edit here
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

### Signing for Google Play

Without signing secrets the workflow builds an **unsigned** AAB (the download is named `...-UNSIGNED`), which Google Play rejects.
Once the four secrets below are set, every build is signed and verified (download named `...-signed`).

The key you create is your **upload key**. With Play App Signing (on by default for new apps) Google holds the real app-signing key,
so if you ever lose the upload key you can ask Google to reset it — but keep it safe anyway.

**1. Create the keystore** (once, on your computer; needs Java — `keytool` ships with any JDK or Android Studio):

```
keytool -genkeypair -v -keystore riddletiles-upload.jks -alias riddletiles -keyalg RSA -keysize 2048 -validity 10000
```

Pick one password and use it for both the keystore and the key (if asked separately). Answer the name/organisation questions however you like.

**2. Convert it to base64** (one line, no line breaks):

- macOS: `base64 -i riddletiles-upload.jks | pbcopy` (copied to clipboard)
- Linux: `base64 -w0 riddletiles-upload.jks`
- Windows PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("riddletiles-upload.jks")) | Set-Clipboard`

**3. Add 4 repository secrets** — GitHub repo → Settings → Secrets and variables → Actions → *New repository secret*:

| Name | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | the base64 text from step 2 |
| `ANDROID_KEYSTORE_PASSWORD` | your password |
| `ANDROID_KEY_ALIAS` | `riddletiles` |
| `ANDROID_KEY_PASSWORD` | your password (same one) |

**4. Run the build** — Actions → *Build Android AAB* → *Run workflow*, or just push. Download the `riddletiles-aab-N-signed` artifact and upload the `.aab` inside to Play Console.

**5. Back up `riddletiles-upload.jks` and the password** somewhere safe (password manager, cloud drive). Never commit it — `*.jks` and `*.keystore` are git-ignored.

If a secret is wrong the build fails with a message saying which one. The workflow sets `versionCode` to the run number, so each new build can be uploaded as an update.
