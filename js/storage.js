/* =====================================================================
 * Local Storage & Session Cache (Fallback + Game Preferences)
 * ===================================================================== */
window.UnoStorage = (function () {
  const K_CLIENT = 'uno_role_client_id_v1';
  const K_SETTINGS = 'uno_role_settings_v2';
  const K_LOCAL_PROFILE = 'uno_role_local_profile_v2';
  const K_LOCAL_HISTORY = 'uno_role_local_history_v2';
  const K_AUDIO = 'uno_role_audio_v2';
  const K_MP_HANDOFF = 'uno_role_mp_handoff_v1';

  const DEFAULT_SETTINGS = {
    difficulty: 'normal',
    botCount: 3,
    turnSeconds: 20,
    startCards: 7,
    mode: 'uno_role',
    selectedRole: 'random',
    autoSortEveryRound: true
  };

  function read(k, fallback) {
    try { const raw = localStorage.getItem(k); return raw ? JSON.parse(raw) : fallback; }
    catch (_) { return fallback; }
  }
  function write(k, val) {
    try { localStorage.setItem(k, JSON.stringify(val)); } catch (_) {}
  }

  function getClientId() {
    let id = read(K_CLIENT, null);
    if (!id) {
      id = 'cli_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9);
      write(K_CLIENT, id);
    }
    return id;
  }

  function getSettings() {
    return Object.assign({}, DEFAULT_SETTINGS, read(K_SETTINGS, {}));
  }
  function saveSettings(patch) {
    const next = Object.assign(getSettings(), patch || {});
    write(K_SETTINGS, next);
    return next;
  }

  function getAudio() {
    return Object.assign({ muted: false, sfx: true, bgm: true, volume: 0.42, bgmVolume: 0.65, sfxVolume: 0.92 }, read(K_AUDIO, {}));
  }
  function saveAudio(patch) {
    const next = Object.assign(getAudio(), patch || {});
    write(K_AUDIO, next);
    return next;
  }

  function defaultLocalProfile() {
    return {
      id: 'local',
      username: 'tamu',
      display_name: 'Tamu',
      avatar: 'role:hacker',
      level: 1, xp: 0, elo: 1000, solo_elo: 1000,
      matches: 0, wins: 0, losses: 0, pvp_matches: 0, pvp_wins: 0,
      mercy_knockouts: 0, win_streak: 0, best_streak: 0,
      skills_used: 0, fastest_win_sec: null, roles_played: {},
      ghoust_unlocked: false, isLocal: true
    };
  }
  function getLocalProfile() {
    return Object.assign(defaultLocalProfile(), read(K_LOCAL_PROFILE, {}));
  }
  function saveLocalProfile(patch) {
    const next = Object.assign(getLocalProfile(), patch || {});
    write(K_LOCAL_PROFILE, next);
    return next;
  }

  function getLocalHistory() {
    return read(K_LOCAL_HISTORY, []);
  }
  function pushLocalHistory(entry) {
    const arr = getLocalHistory();
    arr.unshift(Object.assign({ created_at: new Date().toISOString() }, entry));
    write(K_LOCAL_HISTORY, arr.slice(0, 40));
  }

  function recordLocalMatch(opts) {
    const p = getLocalProfile();
    const { matchType = 'solo', won = false, knockedOut = false, difficulty = 'normal',
            roleId = null, mode = 'uno_role', placement = 1, playerCount = 4,
            cardsLeft = 0, durationSec = 0, skillsUsed = 0, reason = '', roomCode = null } = opts;
    const baseElo = matchType === 'pvp_ranked' ? p.elo : p.solo_elo;
    const { eloDelta, xpGain } = window.UnoRank.computeLocalDelta({
      matchType, difficulty, won, knockedOut, placement, playerCount,
      currentElo: baseElo, skillsUsed, winStreak: p.win_streak
    });
    const xpRes = window.UnoRank.addXp(p.level, p.xp, xpGain);
    const nextStreak = won ? p.win_streak + 1 : 0;
    const rolesPlayed = Object.assign({}, p.roles_played || {});
    if (roleId) rolesPlayed[roleId] = (rolesPlayed[roleId] || 0) + 1;

    const updated = saveLocalProfile({
      level: xpRes.level,
      xp: xpRes.xp,
      elo: matchType === 'pvp_ranked' ? Math.max(100, p.elo + eloDelta) : p.elo,
      solo_elo: matchType === 'solo' ? Math.max(100, p.solo_elo + eloDelta) : p.solo_elo,
      matches: p.matches + 1,
      wins: p.wins + (won ? 1 : 0),
      losses: p.losses + (won ? 0 : 1),
      pvp_matches: p.pvp_matches + (matchType.startsWith('pvp_') ? 1 : 0),
      pvp_wins: p.pvp_wins + (matchType.startsWith('pvp_') && won ? 1 : 0),
      mercy_knockouts: p.mercy_knockouts + (knockedOut ? 1 : 0),
      win_streak: nextStreak,
      best_streak: Math.max(p.best_streak, nextStreak),
      skills_used: p.skills_used + (skillsUsed || 0),
      fastest_win_sec: won && durationSec > 0 ? Math.min(p.fastest_win_sec || 999999, durationSec) : p.fastest_win_sec,
      roles_played: rolesPlayed,
      ghoust_unlocked: p.ghoust_unlocked || won
    });

    pushLocalHistory({
      mode, match_type: matchType, difficulty, role_id: roleId, room_code: roomCode,
      placement, player_count: playerCount, won, knocked_out: knockedOut,
      cards_left: cardsLeft, duration_sec: durationSec, skills_used: skillsUsed,
      elo_delta: eloDelta, xp_gained: xpGain, reason
    });

    return {
      profile: updated, elo_delta: eloDelta, xp_gained: xpGain,
      old_level: xpRes.oldLevel, new_level: xpRes.level, leveled_up: xpRes.leveledUp
    };
  }

  function setMpHandoff(data) {
    try { sessionStorage.setItem(K_MP_HANDOFF, JSON.stringify(data)); } catch (_) {}
  }
  function getMpHandoff() {
    try { const raw = sessionStorage.getItem(K_MP_HANDOFF); return raw ? JSON.parse(raw) : null; }
    catch (_) { return null; }
  }
  function clearMpHandoff() {
    try { sessionStorage.removeItem(K_MP_HANDOFF); } catch (_) {}
  }

  function clearAll() {
    [K_SETTINGS, K_LOCAL_PROFILE, K_LOCAL_HISTORY, K_AUDIO, 'uno_role_local_rooms_v1'].forEach(k => localStorage.removeItem(k));
    try { sessionStorage.removeItem(K_MP_HANDOFF); } catch (_) {}
  }

  return {
    getClientId, getSettings, saveSettings, getAudio, saveAudio,
    getLocalProfile, saveLocalProfile, getLocalHistory, recordLocalMatch,
    setMpHandoff, getMpHandoff, clearMpHandoff, clearAll
  };
})();

// ---- Compatibility shims for engine.js & game controllers ----
(function () {
  const S = window.UnoStorage;
  const origGetSettings = S.getSettings;
  const origSaveSettings = S.saveSettings;

  S.getSettings = function () {
    const s = origGetSettings();
    const a = S.getAudio();
    return Object.assign({}, s, {
      mercyLimit: Number(s.mercyLimit) || 25,
      sfxEnabled: !a.muted && a.sfx !== false,
      musicEnabled: !a.muted && a.bgm !== false
    });
  };
  S.saveSettings = function (patch) {
    if (patch && ('sfxEnabled' in patch || 'musicEnabled' in patch)) {
      const audioPatch = {};
      if ('sfxEnabled' in patch) audioPatch.sfx = !!patch.sfxEnabled;
      if ('musicEnabled' in patch) audioPatch.bgm = !!patch.musicEnabled;
      if (audioPatch.sfx || audioPatch.bgm) audioPatch.muted = false;
      S.saveAudio(audioPatch);
    }
    return origSaveSettings(patch);
  };
  S.getCurrentUser = function () {
    const b = window.UnoBackend ? window.UnoBackend.getState() : null;
    const p = (b && b.profile) ? b.profile : S.getLocalProfile();
    return Object.assign({}, p, {
      displayName: p.display_name || p.displayName || 'Tamu',
      username: p.username || 'tamu',
      wins: Number(p.wins || 0),
      losses: Number(p.losses || 0),
      matches: Number(p.matches || 0),
      ghoustUnlocked: !!p.ghoust_unlocked
    });
  };
  S.hasWonEver = function () {
    const u = S.getCurrentUser();
    return !!(u.ghoustUnlocked || u.wins > 0);
  };
  S.recordMatch = function (opts) {
    return S.recordLocalMatch(opts);
  };
})();
