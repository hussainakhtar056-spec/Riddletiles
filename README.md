# Riddle Tiles

An endless riddle game: read the riddle, then tap the letter tiles to spell the answer, then on to the next one.

- **Home screen** — Play button (shows your current riddle number), run in a row, Riddle of the Day card with its own daily streak, sound on/off.
- **Endless riddles** — all 365 riddles one after another, getting harder as you go: each riddle is rated
  easy / medium / hard (`d: 1|2|3` in `www/riddles.js`), the order runs easy → hard (shuffled within each level),
  and later riddles get more decoy letter tiles. Progress is saved. After all 365, a new order starts.
- **🔥 In a row** — in endless mode the fire icon counts riddles solved in a row. Filling the tiles with a wrong
  answer resets it to 0 (hints are fine). Your current and best run show on the home screen.
- **Letter tiles** — tap a tile to place it, tap a filled slot to send it back. Shuffle / Clear buttons. Physical keyboard works too.
- **Hints** — 2 free hints per riddle: the first shows a text clue, the second reveals a letter. After that, a
  **"Watch an ad for 1 more hint"** button reveals one more letter per rewarded ad (the last letter is never given away).
- **Riddle of the Day + streak** — a special daily riddle on the home screen (Jan 1 = riddle 1 … Dec 31 = riddle 365).
  Solving it on consecutive days grows your 🔥 streak; miss a day and it resets. Endless play doesn't affect the streak,
  and endless mode never serves today's daily riddle before you've solved it.
- **Sound effects** — tile taps, wrong answer, hints, correct answer, streak; generated in code (no audio files), mute button remembered.
- Android **Back** button returns from a riddle to the home screen.

Progress is stored on-device in `localStorage`.

## Ads (Google AdMob)

The Android app shows a banner at the bottom, an interstitial every 5th endless riddle, and a rewarded ad when a player asks for an extra hint, using
[@capacitor-community/admob](https://github.com/capacitor-community/admob). On launch it first asks Google's
consent popup (UMP) where the law requires it (EEA/UK/Switzerland etc.); ads load only once Google says they may.
A "Privacy settings" link appears in the footer for users who must be able to change their choice. In a desktop browser ads are off.

**Currently using Google's TEST IDs.** Before release:

1. In AdMob, create the app and three ad units (Banner, Interstitial, Rewarded).
2. `android/app/src/main/res/values/strings.xml` → set `admob_app_id` to your App ID (`ca-app-pub-…~…`).
3. `www/ads.js` → set `BANNER_ID`, `INTERSTITIAL_ID` and `REWARDED_ID` to your ad unit IDs (`ca-app-pub-…/…`) and `TESTING = false`.
4. AdMob → Privacy & messaging → create a **GDPR** message (and a US states message), and publish it — this is the consent popup.

Never tap your own live ads; keep `TESTING = true` while developing.

## Project layout

```
www/                 the game (plain HTML/CSS/JS, no build step)
  riddles.js         the 365 riddles — edit here
  app.js / ads.js / sound.js   game logic, AdMob ads, sound effects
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
