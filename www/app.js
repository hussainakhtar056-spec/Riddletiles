(() => {
  "use strict";

  const RIDDLES = window.RIDDLES;
  const MAX_HINTS = 3; // 1st hint = text clue, the rest reveal letters
  const STORE_KEY = "riddletiles-v1";
  const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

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

  // ---------- persistence ----------
  function loadStore() {
    try {
      return Object.assign(
        { streak: 0, best: 0, lastSolvedDay: null, bonusSolved: 0, daily: null },
        JSON.parse(localStorage.getItem(STORE_KEY)) || {}
      );
    } catch {
      return { streak: 0, best: 0, lastSolvedDay: null, bonusSolved: 0, daily: null };
    }
  }
  function saveStore() {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  }

  let store = loadStore();

  // Streak is broken if the last solved day is before yesterday.
  function currentStreak() {
    const { dayNum } = todayInfo();
    if (store.lastSolvedDay === null) return 0;
    if (store.lastSolvedDay >= dayNum - 1) return store.streak;
    return 0;
  }

  // ---------- game state ----------
  let game = null; // { mode, index, answer, tiles[], slots[], revealed:Set, hintsUsed, solved, seed }
  let today = todayInfo();

  // One riddle per day of the year: Jan 1 -> riddle 1 ... Dec 31 -> riddle 365.
  // (Dec 31 in a leap year is day 366 and wraps to riddle 1.)
  function dailyIndex(dayOfYear) {
    return dayOfYear % RIDDLES.length;
  }

  function buildTiles(answer, seed) {
    const rand = rng(seed);
    const total = Math.min(14, Math.max(8, answer.length + 4));
    const letters = answer.split("");
    while (letters.length < total) {
      letters.push(ALPHABET[Math.floor(rand() * 26)]);
    }
    return shuffle(letters, rand);
  }

  function startGame(mode, index) {
    const r = RIDDLES[index];
    const seed = hashString(`${mode}:${index}:${mode === "daily" ? today.key : Date.now()}`);
    game = {
      mode,
      index,
      answer: r.a.toUpperCase(),
      tiles: buildTiles(r.a.toUpperCase(), seed),
      slots: new Array(r.a.length).fill(null),
      revealed: new Set(),
      hintsUsed: 0,
      solved: false,
    };

    if (mode === "daily" && store.daily && store.daily.key === today.key) {
      // Restore today's hints / solved state
      const { hintsUsed, solved } = store.daily;
      for (let i = 0; i < hintsUsed; i++) applyHint(true);
      if (solved) fillSolved();
    }
    render();
    setMessage("");
  }

  function startDaily() {
    today = todayInfo();
    startGame("daily", dailyIndex(today.dayOfYear));
  }

  let lastBonus = -1;
  function startBonus() {
    const daily = dailyIndex(today.dayOfYear);
    let idx;
    do {
      idx = Math.floor(Math.random() * RIDDLES.length);
    } while ((idx === daily || idx === lastBonus) && RIDDLES.length > 2);
    lastBonus = idx;
    startGame("bonus", idx);
    if (window.Ads) window.Ads.onBonusStart();
  }

  // ---------- actions ----------
  function placeTile(tileIdx) {
    if (game.solved) return;
    if (game.slots.includes(tileIdx)) return;
    const empty = game.slots.findIndex((v) => v === null);
    if (empty === -1) return;
    game.slots[empty] = tileIdx;
    setMessage("");
    render();
    if (game.slots.every((v) => v !== null)) checkAnswer();
  }

  function removeFromSlot(slotIdx) {
    if (game.solved || game.revealed.has(slotIdx)) return;
    if (game.slots[slotIdx] === null) return;
    game.slots[slotIdx] = null;
    setMessage("");
    render();
  }

  function clearSlots() {
    if (game.solved) return;
    game.slots = game.slots.map((v, i) => (game.revealed.has(i) ? v : null));
    setMessage("");
    render();
  }

  function shuffleTiles() {
    if (game.solved) return;
    // Shuffle tile order but keep slot -> letter mapping intact.
    const order = shuffle(game.tiles.map((_, i) => i), Math.random);
    const newTiles = order.map((i) => game.tiles[i]);
    const remap = new Map(order.map((oldIdx, newIdx) => [oldIdx, newIdx]));
    game.tiles = newTiles;
    game.slots = game.slots.map((v) => (v === null ? null : remap.get(v)));
    render();
  }

  // Returns true if something was revealed/shown.
  function applyHint(silent = false) {
    if (game.solved || game.hintsUsed >= MAX_HINTS) return false;

    if (game.hintsUsed === 0) {
      game.hintsUsed++;
      return true; // text clue shown in render()
    }

    // Reveal the first slot that isn't already correct-and-revealed.
    const slotIdx = [...game.answer].findIndex((_, i) => !game.revealed.has(i));
    // Don't reveal the very last unrevealed letter — leave something to solve.
    if (slotIdx === -1 || game.revealed.size >= game.answer.length - 1) {
      if (!silent) setMessage("No more letters to reveal!", "bad");
      return false;
    }
    const letter = game.answer[slotIdx];

    // Free the slot if it holds a tile.
    game.slots[slotIdx] = null;

    // Find a free tile with this letter, otherwise steal one from a non-revealed slot.
    const used = new Set(game.slots.filter((v) => v !== null));
    let tileIdx = game.tiles.findIndex((t, i) => t === letter && !used.has(i));
    if (tileIdx === -1) {
      const s = game.slots.findIndex(
        (v, i) => v !== null && game.tiles[v] === letter && !game.revealed.has(i)
      );
      tileIdx = game.slots[s];
      game.slots[s] = null;
    }
    game.slots[slotIdx] = tileIdx;
    game.revealed.add(slotIdx);
    game.hintsUsed++;
    return true;
  }

  function useHint() {
    if (!applyHint()) {
      if (game.hintsUsed >= MAX_HINTS) setMessage("No hints left!", "bad");
      return;
    }
    if (game.mode === "daily") persistDaily();
    render();
    if (!game.solved && game.slots.every((v) => v !== null)) checkAnswer();
  }

  function checkAnswer() {
    const guess = game.slots.map((v) => game.tiles[v]).join("");
    if (guess === game.answer) {
      onSolved();
    } else {
      setMessage("Not quite — try again!", "bad");
      const el = $("slots");
      el.classList.remove("shake");
      void el.offsetWidth;
      el.classList.add("shake");
    }
  }

  function fillSolved() {
    // Arrange tiles so the slots spell the answer.
    const used = new Set();
    game.slots = [...game.answer].map((ch) => {
      const i = game.tiles.findIndex((t, j) => t === ch && !used.has(j));
      used.add(i);
      return i;
    });
    game.solved = true;
  }

  function onSolved() {
    game.solved = true;
    let title = "Solved!";
    let text;

    if (game.mode === "daily") {
      const prevStreak = currentStreak();
      if (store.lastSolvedDay !== today.dayNum) {
        store.streak = store.lastSolvedDay === today.dayNum - 1 ? prevStreak + 1 : 1;
        store.lastSolvedDay = today.dayNum;
        store.best = Math.max(store.best, store.streak);
      }
      persistDaily();
      text = `You're on a ${store.streak}-day streak! 🔥`;
      if (store.streak === store.best && store.streak > 1) title = "New best streak!";
      $("streak").classList.add("pop");
      setTimeout(() => $("streak").classList.remove("pop"), 600);
    } else {
      store.bonusSolved++;
      saveStore();
      text = `Bonus riddle cracked! That's ${store.bonusSolved} bonus riddle${store.bonusSolved === 1 ? "" : "s"} solved.`;
    }

    setMessage(`The answer is ${game.answer}`, "good");
    render();
    $("slots").classList.add("win");
    setTimeout(() => showModal(title, text), 700);
  }

  function persistDaily() {
    store.daily = { key: today.key, hintsUsed: game.hintsUsed, solved: game.solved };
    saveStore();
  }

  // ---------- UI ----------
  function setMessage(text, kind = "") {
    const el = $("message");
    el.textContent = text;
    el.className = "message " + kind;
  }

  function render() {
    const r = RIDDLES[game.index];
    const isDaily = game.mode === "daily";

    // Header
    const streak = currentStreak();
    $("streakCount").textContent = streak;
    $("streak").classList.toggle("dim", streak === 0);
    $("bestStreak").textContent = store.best;
    $("bonusCount").textContent = store.bonusSolved;

    // Card
    const badge = $("modeBadge");
    badge.textContent = isDaily ? "Daily Riddle" : "Bonus Riddle";
    badge.classList.toggle("bonus", !isDaily);
    $("dateLabel").textContent = isDaily
      ? new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })
      : "Just for fun — doesn't affect your streak";
    $("question").textContent = r.q;
    const clue = $("clue");
    clue.textContent = "💡 " + r.hint;
    clue.classList.toggle("hidden", game.hintsUsed === 0);

    // Slots
    const slotsEl = $("slots");
    slotsEl.classList.remove("win", "shake");
    slotsEl.innerHTML = "";
    slotsEl.style.setProperty("--n", game.slots.length); // lets long answers shrink to fit one row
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

    // Tiles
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

    // Buttons
    const left = MAX_HINTS - game.hintsUsed;
    $("hintLeft").textContent = `(${left})`;
    $("hintBtn").disabled = game.solved || left <= 0;
    $("shuffleBtn").disabled = game.solved;
    $("clearBtn").disabled = game.solved;
    $("bonusBtn").textContent = isDaily ? "⭐ Bonus Riddle" : "⭐ Next Bonus";
    $("dailyBtn").classList.toggle("hidden", isDaily);
    $("modalBonus").textContent = isDaily ? "⭐ Bonus Riddle" : "⭐ Next Bonus";
  }

  let countdownTimer = null;
  function showModal(title, text) {
    $("modalTitle").textContent = title;
    $("modalText").textContent = text;
    $("modalEmoji").textContent = game.mode === "daily" ? "🎉" : "⭐";
    $("overlay").classList.remove("hidden");
    const tick = () => {
      const now = new Date();
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      const s = Math.max(0, Math.floor((midnight - now) / 1000));
      const hh = String(Math.floor(s / 3600)).padStart(2, "0");
      const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
      const ss = String(s % 60).padStart(2, "0");
      $("countdown").textContent = `Next daily riddle in ${hh}:${mm}:${ss}`;
    };
    tick();
    clearInterval(countdownTimer);
    countdownTimer = setInterval(tick, 1000);
  }

  function hideModal() {
    $("overlay").classList.add("hidden");
    clearInterval(countdownTimer);
  }

  // ---------- wiring ----------
  $("hintBtn").addEventListener("click", useHint);
  $("shuffleBtn").addEventListener("click", shuffleTiles);
  $("clearBtn").addEventListener("click", clearSlots);
  $("bonusBtn").addEventListener("click", startBonus);
  $("dailyBtn").addEventListener("click", startDaily);
  $("privacyBtn").addEventListener("click", () => window.Ads && window.Ads.openPrivacyOptions());
  $("modalClose").addEventListener("click", hideModal);
  $("modalBonus").addEventListener("click", () => {
    hideModal();
    startBonus();
  });
  $("overlay").addEventListener("click", (e) => {
    if (e.target.id === "overlay") hideModal();
  });

  // Physical keyboard support (handy on desktop / emulator)
  document.addEventListener("keydown", (e) => {
    if (!game || game.solved) return;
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

  // New day while the app was in the background? Load the new daily riddle.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && todayInfo().key !== today.key && game.mode === "daily") {
      hideModal();
      startDaily();
    }
  });

  startDaily();
})();
