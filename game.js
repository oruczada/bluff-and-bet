import { FIREBASE_CONFIG, IS_FIREBASE_CONFIGURED } from "./firebase-config.js";

const AVATARS = ["🦊", "🐺", "🦝", "🐸", "🐙", "🦁", "🐼", "🤖", "👻", "🐯"];
const BOT_NAMES = ["Viper", "Mina", "Kairo", "Nox", "Zara", "Juno", "Dex", "Sora"];
const DIE_GLYPHS = ["", "⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
const TURN_SECONDS = 15;

// --- Web Audio Synthesizer (Zero External Files) ---
class SoundFX {
  constructor() {
    this.muted = false;
    this.ctx = null;
  }
  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
  }
  tone(freq, dur = 0.12, type = "triangle", gainVal = 0.14) {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
    gain.gain.setValueAtTime(gainVal, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + dur);
  }
  click() { this.tone(520, 0.06, "sine", 0.1); }
  bid() { this.tone(420, 0.09, "triangle", 0.15); setTimeout(() => this.tone(640, 0.12, "triangle", 0.15), 60); }
  roll() {
    [220, 290, 250, 340].forEach((f, i) => setTimeout(() => this.tone(f, 0.06, "square", 0.06), i * 45));
  }
  liar() {
    this.tone(180, 0.25, "sawtooth", 0.18);
    setTimeout(() => this.tone(130, 0.35, "sawtooth", 0.2), 140);
  }
  win() {
    [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.18, "triangle", 0.16), i * 100));
  }
}

const sfx = new SoundFX();

// --- State ---
const state = {
  myId: "p_" + Math.random().toString(36).slice(2, 9),
  myName: localStorage.getItem("bb_name") || "Player" + Math.floor(10 + Math.random() * 89),
  avatarIdx: Number(localStorage.getItem("bb_avatar") || 0),
  roomCode: null,
  isHost: true,
  room: null,
  selectedQty: 1,
  selectedFace: 2,
  hideDice: false,
  turnDeadline: 0,
  timerInterval: null,
  botTimeout: null,
  db: null,
  fbRefs: null
};

// --- DOM Helpers ---
const $ = (id) => document.getElementById(id);

function rollDice(count) {
  return Array.from({ length: count }, () => 1 + Math.floor(Math.random() * 6));
}

function genRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  return Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
}

function isValidBid(newBid, currentBid) {
  if (!newBid || newBid.qty < 1 || newBid.face < 1 || newBid.face > 6) return false;
  if (!currentBid) return true;
  if (newBid.qty > currentBid.qty) return true;
  if (newBid.qty === currentBid.qty && newBid.face > currentBid.face) return true;
  return false;
}

function nextMinimumBid(currentBid) {
  if (!currentBid) return { qty: 1, face: 2 };
  if (currentBid.face < 6) return { qty: currentBid.qty, face: currentBid.face + 1 };
  return { qty: currentBid.qty + 1, face: 2 };
}

function countMatchingDice(players, targetFace) {
  let total = 0;
  Object.values(players).forEach((p) => {
    if (!p.dice || p.dice.length === 0) return;
    p.dice.forEach((d) => {
      if (d === targetFace || (targetFace !== 1 && d === 1)) total++;
    });
  });
  return total;
}

// --- Optional Firebase Realtime Database Wiring ---
async function initFirebaseIfConfigured() {
  if (!IS_FIREBASE_CONFIGURED) return;
  try {
    const [{ initializeApp }, { getAuth, signInAnonymously }, dbMod] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js"),
      import("https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js")
    ]);
    const app = initializeApp(FIREBASE_CONFIG);
    const auth = getAuth(app);
    const cred = await signInAnonymously(auth);
    state.myId = cred.user.uid;
    state.db = dbMod.getDatabase(app);
    state.fbRefs = dbMod;
    $("net-badge").textContent = "ONLINE";
    $("net-badge").className = "badge online";
  } catch (err) {
    console.warn("Firebase unavailable, using instant bot tables:", err);
  }
}

async function syncRoomToCloud() {
  if (!state.db || !state.roomCode || !state.room) return;
  const { ref, set } = state.fbRefs;
  await set(ref(state.db, `rooms/${state.roomCode}`), state.room);
}

// --- Matchmaking & Room Creation ---
function createBotPlayers(count) {
  const usedNames = new Set([state.myName]);
  const usedAvatars = new Set([AVATARS[state.avatarIdx]]);
  const bots = {};
  for (let i = 0; i < count; i++) {
    let name = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
    while (usedNames.has(name)) name = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)] + (i + 2);
    usedNames.add(name);

    let av = AVATARS[Math.floor(Math.random() * AVATARS.length)];
    while (usedAvatars.has(av)) av = AVATARS[(i + 3) % AVATARS.length];
    usedAvatars.add(av);

    const id = `bot_${i + 1}`;
    bots[id] = {
      id,
      name,
      avatar: av,
      isBot: true,
      aggression: 0.35 + Math.random() * 0.45,
      dice: rollDice(4),
      lastBidText: "Ready",
      emote: ""
    };
  }
  return bots;
}

async function startMatch(mode, joinCode = "") {
  sfx.click();
  saveProfile();
  const code = mode === "join" ? joinCode.toUpperCase() : genRoomCode();
  if (mode === "join" && code.length !== 4) {
    showLobbyStatus("Enter a 4-letter room code.");
    return;
  }

  // If Firebase is live, try Quick Play / Private Room in cloud with 4s bot backfill
  if (state.db && mode !== "bots") {
    const { ref, get, set, onValue, update } = state.fbRefs;
    if (mode === "join") {
      const snap = await get(ref(state.db, `rooms/${code}`));
      if (!snap.exists()) {
        showLobbyStatus("Room not found. Check the code!");
        return;
      }
      state.roomCode = code;
      state.isHost = false;
      await update(ref(state.db, `rooms/${code}/players/${state.myId}`), {
        id: state.myId,
        name: state.myName,
        avatar: AVATARS[state.avatarIdx],
        isBot: false,
        dice: rollDice(4),
        lastBidText: "Joined",
        emote: ""
      });
      onValue(ref(state.db, `rooms/${code}`), (s) => {
        if (!s.exists()) return;
        state.room = s.val();
        enterGameScreen();
        renderGame();
      });
      return;
    }

    if (mode === "quick") {
      showLobbyStatus("Searching online tables (4s)...");
      const openSnap = await get(ref(state.db, "open_room"));
      const openVal = openSnap.exists() ? openSnap.val() : null;
      if (openVal && openVal.code && Date.now() - openVal.createdAt < 12000) {
        const targetSnap = await get(ref(state.db, `rooms/${openVal.code}`));
        if (targetSnap.exists() && targetSnap.val().status === "waiting") {
          return startMatch("join", openVal.code);
        }
      }
    }

    // Create waiting room in Firebase, then backfill bots after 4 seconds if seats remain
    state.roomCode = code;
    state.isHost = true;
    const roomObj = {
      code,
      status: "waiting",
      round: 1,
      turnOrder: [state.myId],
      turnIndex: 0,
      currentBid: null,
      revealText: "",
      hitPlayerId: "",
      winnerId: "",
      players: {
        [state.myId]: {
          id: state.myId,
          name: state.myName,
          avatar: AVATARS[state.avatarIdx],
          isBot: false,
          dice: rollDice(4),
          lastBidText: "Waiting",
          emote: ""
        }
      }
    };
    await set(ref(state.db, `rooms/${code}`), roomObj);
    if (mode === "quick") {
      await set(ref(state.db, "open_room"), { code, createdAt: Date.now() });
    }
    showLobbyStatus(mode === "private" ? `Room ${code} created! Waiting for friends (or starting with bots in 4s)...` : "Matching players...");

    onValue(ref(state.db, `rooms/${code}`), (s) => {
      if (!s.exists()) return;
      state.room = s.val();
      if (state.room.status === "playing" || state.room.status === "finished") {
        enterGameScreen();
        renderGame();
      }
    });

    setTimeout(async () => {
      const latest = (await get(ref(state.db, `rooms/${code}`))).val();
      if (!latest || latest.status !== "waiting") return;
      const existingCount = Object.keys(latest.players || {}).length;
      const needed = Math.max(0, 4 - existingCount);
      const bots = createBotPlayers(needed);
      const mergedPlayers = { ...latest.players, ...bots };
      latest.players = mergedPlayers;
      latest.turnOrder = Object.keys(mergedPlayers);
      latest.status = "playing";
      await set(ref(state.db, `rooms/${code}`), latest);
    }, 4000);
    return;
  }

  // Instant Local + 3 AI Bots Mode (Zero Wait)
  state.roomCode = code;
  state.isHost = true;
  const bots = createBotPlayers(3);
  const players = {
    [state.myId]: {
      id: state.myId,
      name: state.myName,
      avatar: AVATARS[state.avatarIdx],
      isBot: false,
      dice: rollDice(4),
      lastBidText: "Ready",
      emote: ""
    },
    ...bots
  };
  state.room = {
    code,
    status: "playing",
    round: 1,
    turnOrder: Object.keys(players),
    turnIndex: 0,
    currentBid: null,
    revealText: "",
    hitPlayerId: "",
    winnerId: "",
    players
  };
  sfx.roll();
  enterGameScreen();
  startTurnCycle();
}

// --- Turn Engine ---
function activePlayerIds() {
  return state.room.turnOrder.filter((id) => (state.room.players[id]?.dice?.length || 0) > 0);
}

function currentTurnPlayerId() {
  const active = activePlayerIds();
  if (!active.length) return null;
  return active[state.room.turnIndex % active.length];
}

function startTurnCycle() {
  clearInterval(state.timerInterval);
  clearTimeout(state.botTimeout);
  renderGame();

  if (state.room.status !== "playing") return;
  const turnId = currentTurnPlayerId();
  const turnPlayer = state.room.players[turnId];
  if (!turnPlayer) return;

  state.turnDeadline = Date.now() + TURN_SECONDS * 1000;
  state.timerInterval = setInterval(() => {
    const left = Math.max(0, state.turnDeadline - Date.now());
    $("timer-bar").style.width = `${(left / (TURN_SECONDS * 1000)) * 100}%`;
    if (left <= 0) {
      clearInterval(state.timerInterval);
      if (turnId === state.myId && state.isHost) {
        if (state.room.currentBid) handleCallLiar(state.myId);
        else handlePlaceBid(state.myId, 1, 2);
      }
    }
  }, 150);

  if (turnPlayer.isBot && state.isHost) {
    const delay = 1300 + Math.random() * 1400;
    state.botTimeout = setTimeout(() => runBotTurn(turnPlayer), delay);
  }
}

function runBotTurn(bot) {
  if (!state.room || state.room.status !== "playing") return;
  const cur = state.room.currentBid;
  const totalDiceInPlay = Object.values(state.room.players).reduce((acc, p) => acc + (p.dice?.length || 0), 0);

  if (!cur) {
    const favFace = bot.dice[0] === 1 ? 3 : bot.dice[0];
    handlePlaceBid(bot.id, 1, favFace);
    return;
  }

  // Estimate expected matching dice (each die has ~1/3 chance when 1s are wild)
  const myMatches = bot.dice.filter((d) => d === cur.face || (cur.face !== 1 && d === 1)).length;
  const unknownDice = Math.max(0, totalDiceInPlay - bot.dice.length);
  const expectedTotal = myMatches + unknownDice * (cur.face === 1 ? 0.17 : 0.34);

  if (cur.qty > expectedTotal + bot.aggression * 1.35) {
    handleCallLiar(bot.id);
  } else {
    const next = nextMinimumBid(cur);
    handlePlaceBid(bot.id, next.qty, next.face);
  }
}

async function handlePlaceBid(playerId, qty, face) {
  const newBid = { qty, face, bidderId: playerId };
  if (!isValidBid(newBid, state.room.currentBid)) return;

  sfx.bid();
  state.room.revealText = "";
  state.room.hitPlayerId = "";
  state.room.currentBid = newBid;
  state.room.players[playerId].lastBidText = `${qty}× ${DIE_GLYPHS[face]}`;

  const active = activePlayerIds();
  const idx = active.indexOf(playerId);
  state.room.turnIndex = (idx + 1) % active.length;

  // Pre-set selector to next valid minimum bid for smooth 1-tap play
  const next = nextMinimumBid(newBid);
  state.selectedQty = next.qty;
  state.selectedFace = next.face;

  await syncRoomToCloud();
  startTurnCycle();
}

async function handleCallLiar(callerId) {
  const bid = state.room.currentBid;
  if (!bid) return;
  clearInterval(state.timerInterval);
  clearTimeout(state.botTimeout);
  sfx.liar();

  const actualCount = countMatchingDice(state.room.players, bid.face);
  const bidderWon = actualCount >= bid.qty;
  const loserId = bidderWon ? callerId : bid.bidderId;

  const callerName = state.room.players[callerId].name;
  const bidderName = state.room.players[bid.bidderId].name;
  const loserName = state.room.players[loserId].name;

  state.room.revealText = `${callerName} called LIAR on ${bidderName}'s ${bid.qty}× ${DIE_GLYPHS[bid.face]}! Found ${actualCount} → ${loserName} loses 1 die!`;
  state.room.hitPlayerId = loserId;

  // Deduct 1 die from loser
  const loserDice = state.room.players[loserId].dice || [];
  loserDice.pop();
  state.room.players[loserId].dice = loserDice;

  renderGame(true); // Show all cups lifted briefly
  await syncRoomToCloud();

  setTimeout(async () => {
    if (!state.room) return;
    const survivors = activePlayerIds();
    if (survivors.length <= 1) {
      state.room.status = "finished";
      state.room.winnerId = survivors[0] || state.myId;
      await syncRoomToCloud();
      renderGame();
      return;
    }

    // Re-roll remaining dice for next round
    Object.values(state.room.players).forEach((p) => {
      if (p.dice && p.dice.length > 0) {
        p.dice = rollDice(p.dice.length);
        p.lastBidText = "New Cup";
      } else {
        p.lastBidText = "OUT";
      }
    });

    state.room.round += 1;
    state.room.currentBid = null;
    state.room.hitPlayerId = "";
    const nextStarterIdx = survivors.includes(loserId) ? survivors.indexOf(loserId) : 0;
    state.room.turnIndex = nextStarterIdx;
    state.selectedQty = 1;
    state.selectedFace = 2;

    sfx.roll();
    await syncRoomToCloud();
    startTurnCycle();
  }, 2800);
}

// --- Rendering ---
function enterGameScreen() {
  $("lobby-screen").classList.remove("active");
  $("game-screen").classList.add("active");
  $("gameover-modal").classList.add("hidden");
}

function renderGame(revealAllCups = false) {
  if (!state.room) return;
  const r = state.room;
  const turnId = currentTurnPlayerId();
  const isMyTurn = r.status === "playing" && turnId === state.myId;

  $("room-tag").textContent = `ROOM: ${r.code}`;
  $("round-tag").textContent = `ROUND ${r.round}`;

  // Opponents
  const oppGrid = $("opponents-grid");
  oppGrid.innerHTML = "";
  Object.values(r.players)
    .filter((p) => p.id !== state.myId)
    .forEach((p) => {
      const isOut = !p.dice || p.dice.length === 0;
      const card = document.createElement("div");
      card.className = `opp-card ${p.id === turnId ? "turn" : ""} ${isOut ? "out" : ""} ${r.hitPlayerId === p.id ? "hit" : ""}`;
      const diceDisplay = isOut
        ? "💀 OUT"
        : revealAllCups
        ? p.dice.map((d) => DIE_GLYPHS[d]).join(" ")
        : "🎲".repeat(p.dice.length);

      card.innerHTML = `
        ${p.emote ? `<div class="emote-float">${p.emote}</div>` : ""}
        <div class="opp-avatar">${p.avatar}</div>
        <div class="opp-name">${p.name}</div>
        <div class="opp-dice">${diceDisplay}</div>
        <div class="opp-bid">${p.lastBidText || "..."}</div>
      `;
      oppGrid.appendChild(card);
    });

  // Center Bid Stage
  if (r.currentBid) {
    const bidder = r.players[r.currentBid.bidderId];
    $("current-bid-display").textContent = `${r.currentBid.qty} × ${DIE_GLYPHS[r.currentBid.face]}`;
    $("bidder-name-display").textContent = `Claimed by ${bidder ? bidder.name : "Player"}`;
  } else {
    $("current-bid-display").textContent = "Opening Bid";
    const starter = r.players[turnId];
    $("bidder-name-display").textContent = starter ? `${starter.name}'s turn to open` : "";
  }

  if (r.revealText) {
    $("reveal-banner").textContent = r.revealText;
    $("reveal-banner").classList.remove("hidden");
  } else {
    $("reveal-banner").classList.add("hidden");
  }

  // Local Player Cup
  const me = r.players[state.myId];
  $("my-label").textContent = `${AVATARS[state.avatarIdx]} ${state.myName} (${me?.dice?.length || 0} dice)`;
  const diceRow = $("my-dice-row");
  diceRow.innerHTML = "";
  (me?.dice || []).forEach((val) => {
    const tile = document.createElement("div");
    if (state.hideDice && !revealAllCups) {
      tile.className = "die-tile covered";
      tile.textContent = "?";
    } else {
      tile.className = `die-tile ${val === 1 ? "wild" : ""}`;
      tile.textContent = DIE_GLYPHS[val];
    }
    diceRow.appendChild(tile);
  });

  // Controls
  const dock = document.querySelector(".player-dock");
  dock.classList.toggle("my-turn", isMyTurn);
  $("sel-qty").textContent = state.selectedQty;
  document.querySelectorAll(".face-btn").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.face) === state.selectedFace);
  });

  const candidate = { qty: state.selectedQty, face: state.selectedFace };
  $("bid-btn").disabled = !isMyTurn || !isValidBid(candidate, r.currentBid) || revealAllCups;
  $("liar-btn").disabled = !isMyTurn || !r.currentBid || revealAllCups;

  // Finished Modal
  if (r.status === "finished") {
    clearInterval(state.timerInterval);
    const winner = r.players[r.winnerId];
    const iWon = r.winnerId === state.myId;
    if (iWon) sfx.win();
    $("winner-emoji").textContent = iWon ? "🏆" : winner?.avatar || "🎲";
    $("winner-title").textContent = iWon ? "YOU WIN THE TABLE!" : `${winner?.name || "Opponent"} WINS!`;
    $("winner-sub").textContent = iWon ? "Every bluffer fell into the trap." : "Better luck on the next round.";
    $("gameover-modal").classList.remove("hidden");
  }
}

// --- UI Events ---
function saveProfile() {
  const val = $("player-name").value.trim();
  if (val) state.myName = val;
  localStorage.setItem("bb_name", state.myName);
  localStorage.setItem("bb_avatar", String(state.avatarIdx));
}

function showLobbyStatus(msg) {
  const el = $("lobby-status");
  el.textContent = msg;
  el.classList.remove("hidden");
}

function bindEvents() {
  $("player-name").value = state.myName;
  $("player-avatar").textContent = AVATARS[state.avatarIdx];

  $("prev-avatar").onclick = () => {
    sfx.click();
    state.avatarIdx = (state.avatarIdx - 1 + AVATARS.length) % AVATARS.length;
    $("player-avatar").textContent = AVATARS[state.avatarIdx];
    saveProfile();
  };
  $("next-avatar").onclick = () => {
    sfx.click();
    state.avatarIdx = (state.avatarIdx + 1) % AVATARS.length;
    $("player-avatar").textContent = AVATARS[state.avatarIdx];
    saveProfile();
  };

  $("quick-play-btn").onclick = () => startMatch("quick");
  $("create-room-btn").onclick = () => startMatch("private");
  $("join-room-btn").onclick = () => startMatch("join", $("room-code-input").value.trim());

  $("qty-down").onclick = () => {
    sfx.click();
    state.selectedQty = Math.max(1, state.selectedQty - 1);
    renderGame();
  };
  $("qty-up").onclick = () => {
    sfx.click();
    state.selectedQty = Math.min(16, state.selectedQty + 1);
    renderGame();
  };

  document.querySelectorAll(".face-btn").forEach((btn) => {
    btn.onclick = () => {
      sfx.click();
      state.selectedFace = Number(btn.dataset.face);
      renderGame();
    };
  });

  $("bid-btn").onclick = () => handlePlaceBid(state.myId, state.selectedQty, state.selectedFace);
  $("liar-btn").onclick = () => handleCallLiar(state.myId);

  $("peek-btn").onclick = () => {
    sfx.click();
    state.hideDice = !state.hideDice;
    $("peek-btn").textContent = state.hideDice ? "👁 PEEK" : "👁 HIDE";
    renderGame();
  };

  document.querySelectorAll(".emote-btn").forEach((btn) => {
    btn.onclick = async () => {
      if (!state.room) return;
      sfx.click();
      const em = btn.dataset.emote;
      state.room.players[state.myId].emote = em;
      $("my-emote-pop").textContent = em;
      await syncRoomToCloud();
      setTimeout(async () => {
        if (state.room?.players?.[state.myId]) {
          state.room.players[state.myId].emote = "";
          $("my-emote-pop").textContent = "";
          await syncRoomToCloud();
        }
      }, 2200);
    };
  });

  $("mute-btn").onclick = () => {
    sfx.muted = !sfx.muted;
    $("mute-btn").textContent = sfx.muted ? "🔇" : "🔊";
  };

  $("rules-btn").onclick = () => $("rules-modal").classList.remove("hidden");
  $("close-rules-btn").onclick = () => $("rules-modal").classList.add("hidden");

  $("play-again-btn").onclick = () => startMatch("quick");
  $("leave-btn").onclick = $("back-lobby-btn").onclick = () => {
    clearInterval(state.timerInterval);
    clearTimeout(state.botTimeout);
    state.room = null;
    $("gameover-modal").classList.add("hidden");
    $("game-screen").classList.remove("active");
    $("lobby-screen").classList.add("active");
    $("lobby-status").classList.add("hidden");
  };
}

bindEvents();
initFirebaseIfConfigured();
