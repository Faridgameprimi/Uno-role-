/* =========================================================
 * UNO Role (By Mrfarid) - Storage, Auth & Player Data
 * Client-side persistence using localStorage + SHA-256 hash
 * ========================================================= */
(function () {
  const DB_KEY = "uno_role_mrfarid_db_v1";
  const SESSION_KEY = "uno_role_mrfarid_session_v1";

  const DEFAULT_SETTINGS = {
    startCards: 7,
    mercyLimit: 24,
    botCount: 3,
    difficulty: "normal",
    turnTimer: 25,
    skillTimer: 15,
    selectedRole: "hacker",
    sfxEnabled: true,
    musicEnabled: true,
    volume: 0.55,
    drawUntilPlayable: true,
    language: "id"
  };

  function makeEmptyStats() {
    return {
      matches: 0,
      wins: 0,
      losses: 0,
      mercyKnockouts: 0,
      winStreak: 0,
      bestStreak: 0,
      skillsUsed: 0,
      rolesPlayed: {},
      fastestWinSec: null
    };
  }

  function loadDB() {
    try {
      const raw = localStorage.getItem(DB_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && parsed.users) return parsed;
      }
    } catch (_) {}
    return { users: {}, settings: { ...DEFAULT_SETTINGS } };
  }

  function saveDB(db) {
    try {
      localStorage.setItem(DB_KEY, JSON.stringify(db));
    } catch (e) {
      console.warn("Gagal menyimpan localStorage:", e);
    }
  }

  // Deterministic fallback hash (for file:// without crypto.subtle)
  function fallbackHash(str) {
    let h1 = 0xdeadbeef ^ str.length;
    let h2 = 0x41c6ce57 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return "f_" + (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
  }

  async function hashPassword(password, salt) {
    const input = `${salt}::${password}::mrfarid_uno`;
    try {
      if (window.crypto && window.crypto.subtle) {
        const enc = new TextEncoder().encode(input);
        const buf = await window.crypto.subtle.digest("SHA-256", enc);
        return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
      }
    } catch (_) {}
    return fallbackHash(input);
  }

  function randomSalt() {
    return Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  function sanitizeUsername(u) {
    return String(u || "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
  }

  function getSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function setSession(session) {
    if (!session) localStorage.removeItem(SESSION_KEY);
    else localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  }

  function ensureGuest() {
    const db = loadDB();
    let s = getSession();
    if (!s) {
      s = { type: "guest", username: "guest", displayName: "Tamu (Guest)", avatar: "🃏" };
      setSession(s);
    }
    if (!db.settings) {
      db.settings = { ...DEFAULT_SETTINGS };
      saveDB(db);
    }
    return s;
  }

  function getCurrentUser() {
    const s = ensureGuest();
    if (s.type === "guest") {
      return {
        isGuest: true,
        username: "guest",
        displayName: s.displayName || "Tamu (Guest)",
        avatar: s.avatar || "🃏",
        stats: getGuestStats(),
        history: getGuestHistory()
      };
    }
    const db = loadDB();
    const rec = db.users[s.username];
    if (!rec) {
      const g = { type: "guest", username: "guest", displayName: "Tamu (Guest)", avatar: "🃏" };
      setSession(g);
      return getCurrentUser();
    }
    return {
      isGuest: false,
      username: rec.username,
      displayName: rec.displayName,
      avatar: rec.avatar || "👑",
      createdAt: rec.createdAt,
      stats: { ...makeEmptyStats(), ...(rec.stats || {}) },
      history: Array.isArray(rec.history) ? rec.history : []
    };
  }

  function getGuestStats() {
    try {
      const raw = localStorage.getItem("uno_role_mrfarid_guest_stats");
      return raw ? { ...makeEmptyStats(), ...JSON.parse(raw) } : makeEmptyStats();
    } catch (_) { return makeEmptyStats(); }
  }
  function getGuestHistory() {
    try {
      const raw = localStorage.getItem("uno_role_mrfarid_guest_hist");
      return raw ? JSON.parse(raw) : [];
    } catch (_) { return []; }
  }

  async function register({ username, displayName, password, avatar }) {
    const clean = sanitizeUsername(username);
    if (clean.length < 3) return { ok: false, msg: "Username minimal 3 karakter (huruf/angka/_)." };
    if (clean === "guest") return { ok: false, msg: "Username 'guest' dicadangkan sistem." };
    if (!password || String(password).length < 4) return { ok: false, msg: "Password minimal 4 karakter." };

    const db = loadDB();
    if (db.users[clean]) return { ok: false, msg: "Username sudah terdaftar! Silakan login." };

    const salt = randomSalt();
    const passHash = await hashPassword(password, salt);
    db.users[clean] = {
      username: clean,
      displayName: String(displayName || clean).trim().slice(0, 24) || clean,
      avatar: avatar || "👑",
      salt,
      passHash,
      createdAt: new Date().toISOString(),
      stats: makeEmptyStats(),
      history: []
    };
    saveDB(db);
    setSession({ type: "user", username: clean });
    return { ok: true, user: getCurrentUser() };
  }

  async function login({ username, password }) {
    const clean = sanitizeUsername(username);
    const db = loadDB();
    const rec = db.users[clean];
    if (!rec) return { ok: false, msg: "Akun tidak ditemukan. Daftar dulu ya!" };
    const passHash = await hashPassword(password, rec.salt);
    if (passHash !== rec.passHash) return { ok: false, msg: "Password salah!" };
    setSession({ type: "user", username: clean });
    return { ok: true, user: getCurrentUser() };
  }

  function logout() {
    setSession({ type: "guest", username: "guest", displayName: "Tamu (Guest)", avatar: "🃏" });
  }

  function updateProfile({ displayName, avatar }) {
    const s = getSession();
    if (!s || s.type === "guest") return { ok: false, msg: "Login dulu untuk mengedit profil." };
    const db = loadDB();
    const rec = db.users[s.username];
    if (!rec) return { ok: false, msg: "Akun tidak ditemukan." };
    if (displayName) rec.displayName = String(displayName).trim().slice(0, 24);
    if (avatar) rec.avatar = avatar;
    saveDB(db);
    return { ok: true, user: getCurrentUser() };
  }

  function getSettings() {
    const db = loadDB();
    return { ...DEFAULT_SETTINGS, ...(db.settings || {}) };
  }

  function saveSettings(patch) {
    const db = loadDB();
    db.settings = { ...DEFAULT_SETTINGS, ...(db.settings || {}), ...patch };
    saveDB(db);
    return db.settings;
  }

  function recordMatch(result) {
    /* result = { mode, difficulty, roleId, won, knockedOut, cardsLeft, durationSec, skillsUsed, reason } */
    const s = ensureGuest();
    const entry = {
      id: Date.now(),
      date: new Date().toISOString(),
      mode: result.mode || "uno_role",
      difficulty: result.difficulty || "normal",
      roleId: result.roleId || null,
      won: !!result.won,
      knockedOut: !!result.knockedOut,
      cardsLeft: result.cardsLeft ?? 0,
      durationSec: result.durationSec ?? 0,
      skillsUsed: result.skillsUsed ?? 0,
      reason: result.reason || ""
    };

    const applyTo = (stats, hist) => {
      stats.matches += 1;
      stats.skillsUsed += entry.skillsUsed;
      if (entry.roleId) {
        stats.rolesPlayed[entry.roleId] = (stats.rolesPlayed[entry.roleId] || 0) + 1;
      }
      if (entry.won) {
        stats.wins += 1;
        stats.winStreak += 1;
        if (stats.winStreak > stats.bestStreak) stats.bestStreak = stats.winStreak;
        if (stats.fastestWinSec === null || entry.durationSec < stats.fastestWinSec) {
          stats.fastestWinSec = entry.durationSec;
        }
      } else {
        stats.losses += 1;
        stats.winStreak = 0;
        if (entry.knockedOut) stats.mercyKnockouts += 1;
      }
      hist.unshift(entry);
      if (hist.length > 25) hist.length = 25;
    };

    if (s.type === "guest") {
      const stats = getGuestStats();
      const hist = getGuestHistory();
      applyTo(stats, hist);
      localStorage.setItem("uno_role_mrfarid_guest_stats", JSON.stringify(stats));
      localStorage.setItem("uno_role_mrfarid_guest_hist", JSON.stringify(hist));
      return { stats, hist };
    } else {
      const db = loadDB();
      const rec = db.users[s.username];
      if (!rec) return null;
      rec.stats = { ...makeEmptyStats(), ...(rec.stats || {}) };
      rec.history = Array.isArray(rec.history) ? rec.history : [];
      applyTo(rec.stats, rec.history);
      saveDB(db);
      return { stats: rec.stats, hist: rec.history };
    }
  }

  function hasWonEver() {
    const u = getCurrentUser();
    return (u.stats && u.stats.wins >= 1);
  }

  function getLeaderboard() {
    const db = loadDB();
    const list = Object.values(db.users).map(u => {
      const st = { ...makeEmptyStats(), ...(u.stats || {}) };
      const wr = st.matches ? Math.round((st.wins / st.matches) * 100) : 0;
      return {
        username: u.username,
        displayName: u.displayName,
        avatar: u.avatar || "👑",
        wins: st.wins,
        matches: st.matches,
        winRate: wr,
        bestStreak: st.bestStreak
      };
    });
    list.sort((a, b) => b.wins - a.wins || b.winRate - a.winRate || b.bestStreak - a.bestStreak);
    return list;
  }

  function exportAllData() {
    const db = loadDB();
    const payload = {
      app: "UNO Role by Mrfarid",
      exportedAt: new Date().toISOString(),
      db
    };
    return JSON.stringify(payload, null, 2);
  }

  function importAllData(jsonText) {
    try {
      const parsed = JSON.parse(jsonText);
      const db = parsed.db || parsed;
      if (!db || typeof db.users !== "object") {
        return { ok: false, msg: "Format file JSON tidak valid." };
      }
      saveDB(db);
      return { ok: true, msg: `Berhasil impor ${Object.keys(db.users).length} akun!` };
    } catch (_) {
      return { ok: false, msg: "File JSON rusak / gagal dibaca." };
    }
  }

  window.UnoStorage = {
    DEFAULT_SETTINGS,
    getCurrentUser,
    register,
    login,
    logout,
    updateProfile,
    getSettings,
    saveSettings,
    recordMatch,
    hasWonEver,
    getLeaderboard,
    exportAllData,
    importAllData
  };
})();
