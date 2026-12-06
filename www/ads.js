// Google AdMob ads + UMP consent popup (via @capacitor-community/admob).
// Runs only inside the Android app; in a normal browser every call is a no-op.
(() => {
  "use strict";

  // ===================== CONFIG =====================
  // TEST IDs from Google — safe to use while developing. Before release,
  // replace with your own ad unit IDs from the AdMob console, set TESTING
  // to false, and change the App ID in
  // android/app/src/main/res/values/strings.xml (admob_app_id).
  const TESTING = true;
  const BANNER_ID = "ca-app-pub-3940256099942544/9214589741"; // test adaptive banner
  const INTERSTITIAL_ID = "ca-app-pub-3940256099942544/1033173712"; // test interstitial
  const REWARDED_ID = "ca-app-pub-3940256099942544/5224354917"; // test rewarded
  const INTERSTITIAL_EVERY = 5; // show an interstitial every N endless riddles started
  // ==================================================

  const cap = window.Capacitor;
  const isNative = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  const AdMob = isNative ? cap.registerPlugin("AdMob") : null;

  let canRequestAds = false;
  let interstitialReady = false;
  let rewardedReady = false;
  let riddleStarts = 0;
  let pendingReward = null; // { earned, resolve } while a rewarded ad is on screen

  const log = (...a) => console.log("[ads]", ...a);

  async function gatherConsent() {
    // Shows Google's consent popup when required (EEA, UK, Switzerland, some US states).
    let info = await AdMob.requestConsentInfo(
      TESTING ? { debugGeography: 0 /* DISABLED: real location. Use 1 to simulate EEA */ } : {}
    );
    if (!info.canRequestAds && info.isConsentFormAvailable && info.status === "REQUIRED") {
      info = await AdMob.showConsentForm();
    }
    canRequestAds = !!info.canRequestAds;
    // "Privacy settings" button must be offered when Google says so.
    const btn = document.getElementById("privacyBtn");
    if (btn) btn.classList.toggle("hidden", info.privacyOptionsRequirementStatus !== "REQUIRED");
    log("consent", info);
  }

  async function showBanner() {
    await AdMob.addListener("bannerAdSizeChanged", (size) => {
      // Keep the game clear of the banner at the bottom of the screen.
      document.body.style.paddingBottom = (size && size.height ? size.height : 0) + "px";
    });
    await AdMob.showBanner({
      adId: BANNER_ID,
      adSize: "ADAPTIVE_BANNER",
      position: "BOTTOM_CENTER",
      margin: 0,
      isTesting: TESTING,
    });
  }

  async function prepareInterstitial() {
    try {
      await AdMob.prepareInterstitial({ adId: INTERSTITIAL_ID, isTesting: TESTING });
      interstitialReady = true;
    } catch (e) {
      interstitialReady = false;
      log("interstitial load failed", e);
    }
  }

  async function prepareRewarded() {
    try {
      await AdMob.prepareRewardVideoAd({ adId: REWARDED_ID, isTesting: TESTING });
      rewardedReady = true;
    } catch (e) {
      rewardedReady = false;
      log("rewarded load failed", e);
      setTimeout(prepareRewarded, 30000); // try again later (e.g. no internet)
    }
    document.dispatchEvent(new CustomEvent("ads:rewarded-ready"));
  }

  function finishReward() {
    if (!pendingReward) return;
    const { earned, resolve } = pendingReward;
    pendingReward = null;
    resolve(earned);
    prepareRewarded();
  }

  async function start() {
    if (!AdMob) return;
    try {
      await gatherConsent();
    } catch (e) {
      log("consent error", e);
    }
    if (!canRequestAds) return;
    try {
      await AdMob.initialize({ initializeForTesting: TESTING });
      await showBanner();
      await AdMob.addListener("interstitialAdDismissed", prepareInterstitial);
      // Rewarded: the reward event fires only if the ad was watched; dismiss fires either way.
      await AdMob.addListener("onRewardedVideoAdReward", () => pendingReward && (pendingReward.earned = true));
      await AdMob.addListener("onRewardedVideoAdDismissed", finishReward);
      await AdMob.addListener("onRewardedVideoAdFailedToShow", finishReward);
      prepareInterstitial();
      prepareRewarded();
    } catch (e) {
      log("ads error", e);
    }
  }

  window.Ads = {
    // Called by the game each time a new endless riddle starts.
    onRiddleStart() {
      if (!AdMob || !canRequestAds) return;
      riddleStarts++;
      if (riddleStarts % INTERSTITIAL_EVERY === 0 && interstitialReady) {
        interstitialReady = false;
        AdMob.showInterstitial().catch((e) => {
          log("interstitial show failed", e);
          prepareInterstitial();
        });
      }
    },
    // Is a rewarded ad loaded and ready to show? (In a desktop browser: a pretend ad, for testing.)
    rewardedAvailable() {
      return AdMob ? canRequestAds && rewardedReady : true;
    },
    // Shows a rewarded ad. Resolves true only if the player watched it to the end.
    showRewarded() {
      if (!AdMob) return new Promise((r) => setTimeout(() => r(true), 800)); // browser: pretend ad
      if (!canRequestAds || !rewardedReady || pendingReward) return Promise.resolve(false);
      rewardedReady = false;
      return new Promise((resolve) => {
        pendingReward = { earned: false, resolve };
        AdMob.showRewardVideoAd().then(() => pendingReward && (pendingReward.earned = true)).catch((e) => {
          log("rewarded show failed", e);
          finishReward();
        });
      });
    },
    // "Privacy settings" button: lets users change their ad consent.
    async openPrivacyOptions() {
      if (!AdMob) return;
      try {
        await AdMob.showPrivacyOptionsForm();
        const wasAllowed = canRequestAds;
        await gatherConsent();
        if (!wasAllowed && canRequestAds) {
          await AdMob.initialize({ initializeForTesting: TESTING });
          await showBanner();
          await AdMob.addListener("onRewardedVideoAdReward", () => pendingReward && (pendingReward.earned = true));
          await AdMob.addListener("onRewardedVideoAdDismissed", finishReward);
          await AdMob.addListener("onRewardedVideoAdFailedToShow", finishReward);
          prepareInterstitial();
          prepareRewarded();
        }
      } catch (e) {
        log("privacy options error", e);
      }
    },
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
