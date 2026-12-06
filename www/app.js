(() => {
  "use strict";

  const RIDDLES = window.RIDDLES;
  const FREE_HINTS = 2; // per riddle: 1st = text clue, 2nd = reveals a letter. More via rewarded ads.
  const STORE_KEY = "riddletiles-v1";
  const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const DIFFICULTY = { 1: "Easy", 2: "Medium", 3: "Hard" };
  const sound = (name) => window.Sound && window.Sound.play(name);

  // ---------- helpers ----------
  const $ = (id) => document.getElementById(id);

  function todayInfo(now = new Date()) {
    const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
    const key = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const dayNum = Math.floor(Date.UTC(y, m, d) / 86400000);
    const dayOfYear = dayNum - Math.floor(Date.UTC(y, 0, 1) / 86400000); // 0 = January 1
    return { key, dayNum, dayOfYear };
  }

  function hashString(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(arr, rand) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function countdownText() {
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const s = Math.max(0, Math.floor((midnight - now) / 1000));
    const hh = String(Math.floor(s / 3600)).padStart(2, "0");
    const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return `${hh}:${mm}:${ss}`;
  }

  // ---------- persistence ----------
  function loadStore() {
    let s = {};
    try {
      s = JSON.parse(localStorage.getItem(STORE_KEY)) || {};
    } catch {
      s = {};
    }
    return Object.assign(
      {
        streak: 0,
        best: 0,
        lastSolvedDay: null,
        solvedCount: s.bonusSolved || 0, // older versions counted bonus riddles
        daily: null, // { key, hintsUsed, solved }
        endless: null, // { order, sorted, cycle, pos, hintsUsed }
        run: 0, // endless riddles solved in a row (a wrong answer resets it)
        bestRun: 0,
      },
      s
    );
  }
  function saveStore() {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  }

  let store = loadStore();
  let today = todayInfo();

  // Streak: consecutive days on which the Riddle of the Day was solved.
  function currentStreak() {
    const { dayNum } = todayInfo();
    if (store.lastSolvedDay === null) return 0;
    if (store.lastSolvedDay >= dayNum - 1) return store.streak;
    return 0;
  }

  // ---------- which riddle ----------
  // Riddle of the Day: Jan 1 -> riddle 1 ... Dec 31 -> riddle 365 (day 366 wraps to 1).
  function dailyIndex() {
    return today.dayOfYear % RIDDLES.length;
  }
  function dailySolvedToday() {
    return !!(store.daily && store.daily.key === today.key && store.daily.solved);
  }

  // Endless: every riddle once, going from easy to hard (shuffled within each difficulty,
  // with a little overlap so the step up is gradual), then a fresh order. Progress is saved.
  function byDifficulty(indexes) {
    return indexes
      .map((i) => ({ i, k: (RIDDLES[i].d || 2) + Math.random() * 1.2 }))
      .sort((x, y) => x.k - y.k)
      .map((x) => x.i);
  }
  function newOrder() {
    return byDifficulty(RIDDLES.map((_, i) => i));
  }
  function endlessState() {
    const e = store.endless;
    if (!e || !Array.isArray(e.order) || e.order.length !== RIDDLES.length) {
      store.endless = { order: newOrder(), sorted: true, cycle: 0, pos: 0, hintsUsed: 0 };
      saveStore();
    } else if (!e.sorted) {
      // Saved by an older version (random order): keep what's been played, sort the rest easy -> hard.
      e.order = e.order.slice(0, e.pos).concat(byDifficulty(e.order.slice(e.pos)));
      e.sorted = true;
      saveStore();
    }
    return store.endless;
  }
  function endlessIndex() {
    const e = endlessState();
    // Don't spoil the Riddle of the Day: if it's up next today, swap it with the riddle after it.
    if (e.order[e.pos] === dailyIndex() && !dailySolvedToday() && e.pos + 1 < e.order.length && e.hintsUsed === 0) {
      [e.order[e.pos], e.order[e.pos + 1]] = [e.order[e.pos + 1], e.order[e.pos]];
      saveStore();
    }
    return e.order[e.pos];
  }
  function endlessLevel() {
    const e = endlessState();
    return e.cycle * RIDDLES.length + e.pos + 1;
  }
  function advanceEndless() {
    const e = endlessState();
    e.pos += 1;
    e.hintsUsed = 0;
    if (e.pos >= e.order.length) {
      e.order = newOrder();
      e.sorted = true;
      e.pos = 0;
      e.cycle += 1;
    }
    saveStore();
  }

  // ---------- game state ----------
  let game = null; // { mode, index, answer, tiles[], slots[], revealed:Set, hintsUsed, solved }

  // Later endless riddles get more decoy letters: tier 0 (first 25) .. tier 3 (after 250).
  function decoyTier(mode) {
    if (mode === "daily") return 1;
    const level = endlessLevel();
    return level <= 25 ? 0 : level <= 100 ? 1 : level <= 250 ? 2 : 3;
  }

  function buildTiles(answer, seed, tier = 1) {
    const rand = rng(seed);
    const total = Math.min(14, Math.max(7 + tier, answer.length + 3 + tier));
    const letters = answer.split("");
    while (letters.length < total) letters.push(ALPHABET[Math.floor(rand() * 26)]);
    return shuffle(letters, rand);
  }

  function startGame(mode, index, savedHints = 0, solved = false) {
    const r = RIDDLES[index];
    const answer = r.a.toUpperCase();
    const seed = hashString(`${mode}:${index}:${mode === "daily" ? today.key : endlessLevel()}`);
    game = {
      mode,
      index,
      answer,
      tiles: buildTiles(answer, seed, decoyTier(mode)),
      slots: new Array(answer.length).fill(null),
      revealed: new Set(),
      hintsUsed: 0,
      solved: false,
    };
    for (let i = 0; i < savedHints; i++) applyHint();
    if (solved) fillSolved();
    setMessage("");
    renderGame();
  }

  function playDaily() {
    today = todayInfo();
    const d = store.daily && store.daily.key === today.key ? store.daily : { hintsUsed: 0, solved: false };
    startGame("daily", dailyIndex(), d.hintsUsed, d.solved);
    showScreen("game");
  }

  function playEndless(isNew = false) {
    today = todayInfo();
    const idx = endlessIndex();
    startGame("endless", idx, endlessState().hintsUsed);
    if (isNew && window.Ads) window.Ads.onRiddleStart();
    showScreen("game");
  }

  // ---------- actions ----------
  function placeTile(tileIdx) {
    if (game.solved || game.slots.includes(tileIdx)) return;
    const empty = game.slots.findIndex((v) => v === null);
    if (empty === -1) return;
    game.slots[empty] = tileIdx;
    sound("tap");
    setMessage("");
    renderGame();
    if (game.slots.every((v) => v !== null)) checkAnswer();
  }

  function removeFromSlot(slotIdx) {
    if (game.solved || game.revealed.has(slotIdx) || game.slots[slotIdx] === null) return;
    game.slots[slotIdx] = null;
    sound("untap");
    setMessage("");
    renderGame();
  }

  function clearSlots() {
    if (game.solved) return;
    game.slots = game.slots.map((v, i) => (game.revealed.has(i) ? v : null));
    sound("untap");
    setMessage("");
    renderGame();
  }

  function shuffleTiles() {
    if (game.solved) return;
    const order = shuffle(game.tiles.map((_, i) => i), Math.random);
    const newTiles = order.map((i) => game.tiles[i]);
    const remap = new Map(order.map((oldIdx, newIdx) => [oldIdx, newIdx]));
    game.tiles = newTiles;
    game.slots = game.slots.map((v) => (v === null ? null : remap.get(v)));
    sound("button");
    renderGame();
  }

  // Can another letter still be revealed? (The last letter is always left for the player.)
  function canRevealLetter() {
    return !game.solved && game.revealed.size < game.answer.length - 1;
  }

  // Applies the next hint: the 1st shows the text clue, every later one reveals a letter.
  function applyHint() {
    if (game.solved) return false;
    if (game.hintsUsed === 0) {
      game.hintsUsed = 1;
      return true;
    }
    if (!canRevealLetter()) return false;
    const slotIdx = [...game.answer].findIndex((_, i) => !game.revealed.has(i));
    const letter = game.answer[slotIdx];
    game.slots[slotIdx] = null;
    const used = new Set(game.slots.filter((v) => v !== null));
    let tileIdx = game.tiles.findIndex((t, i) => t === letter && !used.has(i));
    if (tileIdx === -1) {
      const s = game.slots.findIndex((v, i) => v !== null && game.tiles[v] === letter && !game.revealed.has(i));
      tileIdx = game.slots[s];
      game.slots[s] = null;
    }
    game.slots[slotIdx] = tileIdx;
    game.revealed.add(slotIdx);
    game.hintsUsed++;
    return true;
  }

  function afterHint(soundName) {
    persistProgress();
    sound(soundName);
    renderGame();
    if (!game.solved && game.slots.every((v) => v !== null)) checkAnswer();
  }

  function useHint() {
    if (game.hintsUsed >= FREE_HINTS) return;
    if (!applyHint()) return setMessage("No more letters to reveal!", "bad");
    afterHint("hint");
  }

  let adBusy = false;
  async function useAdHint() {
    if (adBusy || !canRevealLetter() || !window.Ads) return;
    if (!window.Ads.rewardedAvailable()) {
      setMessage("Ad not ready yet — try again in a moment.", "bad");
      return;
    }
    adBusy = true;
    renderGame();
    const earned = await window.Ads.showRewarded();
    adBusy = false;
    if (earned && applyHint()) {
      setMessage("Thanks! Here's a letter.", "good");
      afterHint("reward");
    } else {
      setMessage(earned ? "" : "Watch the whole ad to get the hint.", earned ? "" : "bad");
      renderGame();
    }
  }

  function checkAnswer() {
    const guess = game.slots.map((v) => game.tiles[v]).join("");
    if (guess === game.answer) return onSolved();
    sound("wrong");
    if (game.mode === "endless" && store.run > 0) {
      store.run = 0;
      saveStore();
      renderGame();
      setMessage("Not quite — your run is back to 0. Try again!", "bad");
    } else {
      setMessage("Not quite — try again!", "bad");
    }
    const el = $("slots");
    el.classList.remove("shake");
    void el.offsetWidth;
    el.classList.add("shake");
    if (navigator.vibrate) navigator.vibrate(80);
  }

  function fillSolved() {
    const used = new Set();
    game.slots = [...game.answer].map((ch) => {
      const i = game.tiles.findIndex((t, j) => t === ch && !used.has(j));
      used.add(i);
      return i;
    });
    game.solved = true;
  }

  function persistProgress() {
    if (game.mode === "daily") {
      store.daily = { key: today.key, hintsUsed: game.hintsUsed, solved: game.solved };
    } else {
      endlessState().hintsUsed = game.hintsUsed;
    }
    saveStore();
  }

  function onSolved() {
    game.solved = true;
    let emoji, title, text;

    if (game.mode === "daily") {
      if (store.lastSolvedDay !== today.dayNum) {
        store.streak = store.lastSolvedDay === today.dayNum - 1 ? currentStreak() + 1 : 1;
        store.lastSolvedDay = today.dayNum;
        store.best = Math.max(store.best, store.streak);
      }
      persistProgress();
      emoji = "🔥";
      title = store.streak === store.best && store.streak > 1 ? "New best streak!" : "Riddle of the Day solved!";
      text = `You're on a ${store.streak}-day streak. Come back tomorrow to keep it going!`;
      sound("streak");
    } else {
      store.solvedCount++;
      store.run++;
      const newBest = store.run > store.bestRun;
      store.bestRun = Math.max(store.bestRun, store.run);
      advanceEndless();
      emoji = store.run >= 3 ? "🔥" : "🎉";
      title = newBest && store.run > 1 ? "New best run!" : "Correct!";
      text = `🔥 ${store.run} in a row! That's ${store.solvedCount} riddle${store.solvedCount === 1 ? "" : "s"} solved.`;
      sound("correct");
    }
    saveStore();

    setMessage(`The answer is ${game.answer}`, "good");
    renderGame();
    $("slots").classList.add("win");
    setTimeout(() => showModal(emoji, title, text), 700);
  }

  // ---------- screens ----------
  let screen = "home";
  function showScreen(name) {
    if (name === screen) return;
    if (name === "game") history.pushState({ screen: "game" }, ""); // phone Back button returns home
    screen = name;
    $("home").classList.toggle("hidden", name !== "home");
    $("game").classList.toggle("hidden", name !== "game");
    if (name === "home") renderHome();
    window.scrollTo(0, 0);
  }

  function goHome() {
    hideModal();
    if (screen === "game" && history.state && history.state.screen === "game") history.back();
    else showScreen("home");
  }

  window.addEventListener("popstate", () => {
    hideModal();
    if (screen === "game") {
      screen = "game-closing";
      showScreen("home");
    }
  });

  // ---------- rendering ----------
  function setMessage(text, kind = "") {
    const el = $("message");
    el.textContent = text;
    el.className = "message " + kind;
  }

  function renderSoundButtons() {
    document.querySelectorAll(".soundBtn").forEach((b) => {
      b.textContent = window.Sound && window.Sound.enabled ? "🔊" : "🔇";
    });
  }

  function renderHome() {
    today = todayInfo();
    const streak = currentStreak();
    $("playLevel").textContent = `Riddle #${endlessLevel()}`;
    $("solvedCount").textContent = store.solvedCount;
    $("homeRun").textContent = store.run;
    $("bestRun").textContent = store.bestRun;
    $("homeDate").textContent = new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
    $("homeStreakCount").textContent = streak;
    $("homeStreak").classList.toggle("dim", streak === 0);
    $("bestStreak").textContent = store.best;
    const solved = dailySolvedToday();
    $("dailyCard").classList.toggle("done", solved);
    $("dailyStatus").textContent = solved
      ? `✓ Solved! Next Riddle of the Day in ${countdownText()}`
      : streak > 0
      ? `Solve today's riddle to keep your ${streak}-day streak!`
      : "Solve today's riddle to start a streak.";
    $("dailyBtn").textContent = solved ? "✓ Solved today" : "📅 Play today's riddle";
    renderSoundButtons();
  }

  function renderGame() {
    const r = RIDDLES[game.index];
    const isDaily = game.mode === "daily";

    // Fire icon: endless = riddles solved in a row; Riddle of the Day = daily streak.
    const fire = isDaily ? currentStreak() : store.run;
    $("streakCount").textContent = fire;
    $("streak").classList.toggle("dim", fire === 0);
    $("streak").title = isDaily ? "Daily streak" : "Solved in a row";
    const badge = $("modeBadge");
    badge.textContent = isDaily ? "Riddle of the Day" : `Riddle #${endlessLevel() - (game.solved ? 1 : 0)}`;
    badge.classList.toggle("bonus", !isDaily);
    $("subLabel").textContent = isDaily ? "Solve it to keep your streak 🔥" : `${DIFFICULTY[r.d] || "Medium"} · ${store.solvedCount} solved so far`;
    $("question").textContent = r.q;
    const clue = $("clue");
    clue.textContent = "💡 " + r.hint;
    clue.classList.toggle("hidden", game.hintsUsed === 0);

    const slotsEl = $("slots");
    slotsEl.classList.remove("win", "shake");
    slotsEl.innerHTML = "";
    slotsEl.style.setProperty("--n", game.slots.length);
    game.slots.forEach((tileIdx, i) => {
      const b = document.createElement("button");
      b.className = "slot";
      if (tileIdx !== null) {
        b.textContent = game.tiles[tileIdx];
        b.classList.add("filled");
      }
      if (game.revealed.has(i)) b.classList.add("revealed");
      if (game.solved) b.classList.add("correct");
      b.setAttribute("aria-label", tileIdx === null ? `Empty slot ${i + 1}` : `Slot ${i + 1}: ${game.tiles[tileIdx]}`);
      b.addEventListener("click", () => removeFromSlot(i));
      slotsEl.appendChild(b);
    });

    const tilesEl = $("tiles");
    tilesEl.innerHTML = "";
    const used = new Set(game.slots.filter((v) => v !== null));
    game.tiles.forEach((letter, i) => {
      const b = document.createElement("button");
      b.className = "tile";
      b.textContent = letter;
      if (used.has(i) || game.solved) b.classList.add("used");
      b.addEventListener("click", () => placeTile(i));
      tilesEl.appendChild(b);
    });

    const freeLeft = Math.max(0, FREE_HINTS - game.hintsUsed);
    $("hintLeft").textContent = `(${freeLeft})`;
    $("hintBtn").disabled = game.solved || freeLeft === 0;
    $("shuffleBtn").disabled = game.solved;
    $("clearBtn").disabled = game.solved;

    // Out of free hints: offer a rewarded ad for one more letter.
    const adBtn = $("adHintBtn");
    const showAd = !game.solved && freeLeft === 0 && canRevealLetter();
    adBtn.classList.toggle("hidden", !showAd);
    adBtn.disabled = adBusy;
    adBtn.textContent = adBusy ? "⏳ Loading ad…" : "🎬 Watch an ad for 1 more hint";
    renderSoundButtons();
  }

  let countdownTimer = null;
  function showModal(emoji, title, text) {
    $("modalEmoji").textContent = emoji;
    $("modalTitle").textContent = title;
    $("modalText").textContent = text;
    const isDaily = game.mode === "daily";
    $("modalNext").textContent = isDaily ? "▶ Play more riddles" : "Next riddle ▶";
    $("overlay").classList.remove("hidden");
    const cd = $("countdown");
    cd.classList.toggle("hidden", !isDaily);
    clearInterval(countdownTimer);
    if (isDaily) {
      const tick = () => (cd.textContent = `Next Riddle of the Day in ${countdownText()}`);
      tick();
      countdownTimer = setInterval(tick, 1000);
    }
  }

  function hideModal() {
    $("overlay").classList.add("hidden");
    clearInterval(countdownTimer);
  }

  // ---------- wiring ----------
  const click = (id, fn) => $(id).addEventListener("click", fn);
  click("playBtn", () => {
    sound("button");
    playEndless(false);
  });
  click("dailyBtn", () => {
    sound("button");
    playDaily();
  });
  click("homeBtn", () => {
    sound("button");
    goHome();
  });
  click("hintBtn", useHint);
  click("adHintBtn", useAdHint);
  click("shuffleBtn", shuffleTiles);
  click("clearBtn", clearSlots);
  click("privacyBtn", () => window.Ads && window.Ads.openPrivacyOptions());
  click("modalHome", () => {
    sound("button");
    goHome();
  });
  click("modalNext", () => {
    sound("button");
    hideModal();
    playEndless(true);
  });
  $("overlay").addEventListener("click", (e) => {
    if (e.target.id === "overlay") hideModal();
  });
  document.querySelectorAll(".soundBtn").forEach((b) =>
    b.addEventListener("click", () => {
      window.Sound && window.Sound.toggle();
      renderSoundButtons();
    })
  );
  document.addEventListener("ads:rewarded-ready", () => screen === "game" && game && renderGame());

  // Physical keyboard support (handy on desktop / emulator)
  document.addEventListener("keydown", (e) => {
    if (screen !== "game" || !game || game.solved) return;
    const k = e.key.toUpperCase();
    if (k === "BACKSPACE") {
      for (let i = game.slots.length - 1; i >= 0; i--) {
        if (game.slots[i] !== null && !game.revealed.has(i)) return removeFromSlot(i);
      }
    } else if (/^[A-Z]$/.test(k)) {
      const used = new Set(game.slots.filter((v) => v !== null));
      const i = game.tiles.findIndex((t, j) => t === k && !used.has(j));
      if (i !== -1) placeTile(i);
    }
  });

  // Keep the home screen's countdown/streak fresh; handle a new day while the app was in the background.
  setInterval(() => screen === "home" && renderHome(), 1000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || todayInfo().key === today.key) return;
    today = todayInfo();
    if (screen === "game" && game.mode === "daily") goHome();
    else if (screen === "home") renderHome();
  });

  renderHome();
})();
