/* =====================================================================
 * Supabase Cloud Backend + Realtime Multiplayer + BroadcastChannel Fallback
 * ===================================================================== */
window.UnoBackend = (function () {
  let sb = null;
  let ready = false;
  let initPromise = null;
  let currentUser = null;
  let currentProfile = null;
  let mode = 'local'; // 'supabase' | 'local'
  let authListeners = [];

  const LOCAL_ROOMS_KEY = 'uno_role_local_rooms_v1';
  const roomChannels = new Map();

  function notifyAuth() {
    authListeners.forEach(fn => { try { fn(getState()); } catch (_) {} });
  }
  function onAuthChange(fn) {
    if (typeof fn === 'function') authListeners.push(fn);
  }
  function getState() {
    const profile = currentProfile || window.UnoStorage.getLocalProfile();
    return {
      mode,
      isOnline: mode === 'supabase',
      isLoggedIn: !!(mode === 'supabase' && currentUser),
      user: currentUser,
      profile
    };
  }

  function normalizePresence(p) {
    if (!p || !p.last_seen) return { status: 'offline', last_seen: p?.last_seen || null };
    const age = Date.now() - new Date(p.last_seen).getTime();
    return { status: age < 90000 && p.status === 'online' ? 'online' : (age < 300000 ? 'away' : 'offline'), last_seen: p.last_seen };
  }

  function genRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  async function init() {
    if (initPromise) return initPromise;
    initPromise = (async () => {
      const cfg = await window.UnoConfig.resolve();
      if (cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase && typeof window.supabase.createClient === 'function') {
        try {
          sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
            auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
            realtime: { params: { eventsPerSecond: 15 } }
          });
          mode = 'supabase';
          const { data } = await sb.auth.getSession();
          currentUser = data?.session?.user || null;
          if (currentUser) await refreshProfile();
          sb.auth.onAuthStateChange((_evt, session) => {
            currentUser = session?.user || null;
            setTimeout(async () => {
              if (currentUser) await refreshProfile();
              else currentProfile = null;
              notifyAuth();
            }, 0);
          });
        } catch (err) {
          console.warn('Supabase init gagal, lanjut mode lokal:', err);
          sb = null; mode = 'local';
        }
      } else {
        mode = 'local';
      }
      ready = true;
      notifyAuth();
      return getState();
    })();
    return initPromise;
  }

  function reinit() {
    sb = null; ready = false; initPromise = null;
    currentUser = null; currentProfile = null; mode = 'local';
    return init();
  }

  async function refreshProfile() {
    if (mode !== 'supabase' || !currentUser) return window.UnoStorage.getLocalProfile();
    const { data, error } = await sb.from('profiles').select('*').eq('id', currentUser.id).single();
    if (!error && data) {
      currentProfile = data;
      return data;
    }
    return currentProfile || window.UnoStorage.getLocalProfile();
  }

  /* ---------------- AUTH ---------------- */
  async function register({ email, username, displayName, password, avatar }) {
    await init();
    const uname = String(username || '').trim().toLowerCase();
    const dname = String(displayName || uname).trim();
    const mail = String(email || '').trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(uname)) {
      return { ok: false, msg: 'Username harus 3–20 karakter (huruf kecil, angka, atau _).' };
    }
    if (dname.length < 1 || dname.length > 24) {
      return { ok: false, msg: 'Nama tampilan 1–24 karakter.' };
    }
    if (String(password || '').length < 6) {
      return { ok: false, msg: 'Password minimal 6 karakter.' };
    }
    if (mode !== 'supabase') {
      return { ok: false, msg: 'Server akun belum terhubung. Klik tombol DB di atas untuk menghubungkan Supabase, atau gunakan Mode Tamu.' };
    }
    if (!mail.includes('@')) return { ok: false, msg: 'Masukkan email yang valid.' };

    try {
      const { data: avail } = await sb.rpc('is_username_available', { p_username: uname });
      if (avail === false) return { ok: false, msg: 'Username sudah dipakai pemain lain.' };
    } catch (_) {}

    const { data, error } = await sb.auth.signUp({
      email: mail,
      password,
      options: { data: { username: uname, display_name: dname, avatar: avatar || 'role:hacker' } }
    });
    if (error) return { ok: false, msg: error.message };
    currentUser = data?.user || null;
    if (data?.session) {
      await refreshProfile();
      notifyAuth();
      return { ok: true, msg: 'Akun berhasil dibuat & langsung masuk!', needsEmail: false };
    }
    return { ok: true, msg: 'Akun dibuat! Jika Confirm Email aktif di Supabase, cek inbox Anda.', needsEmail: true };
  }

  async function login({ identifier, password }) {
    await init();
    if (mode !== 'supabase') {
      return { ok: false, msg: 'Server akun belum terhubung. Klik tombol DB untuk konfigurasi Supabase.' };
    }
    const id = String(identifier || '').trim().toLowerCase();
    if (!id || !password) return { ok: false, msg: 'Lengkapi username/email dan password.' };
    let email = id;
    if (!id.includes('@')) {
      const { data: resolved, error: rErr } = await sb.rpc('resolve_login_email', { p_identifier: id });
      if (rErr || !resolved) return { ok: false, msg: 'Username tidak ditemukan.' };
      email = resolved;
    }
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) return { ok: false, msg: error.message === 'Invalid login credentials' ? 'Username/email atau password salah.' : error.message };
    currentUser = data?.user || null;
    await refreshProfile();
    notifyAuth();
    return { ok: true, msg: 'Berhasil masuk!' };
  }

  async function logout() {
    if (mode === 'supabase' && sb) await sb.auth.signOut();
    currentUser = null; currentProfile = null;
    notifyAuth();
  }

  async function updateProfile({ displayName, avatar }) {
    await init();
    const dname = String(displayName || '').trim().slice(0, 24);
    const av = String(avatar || 'role:hacker');
    if (mode === 'supabase' && currentUser) {
      const { data, error } = await sb.from('profiles')
        .update({ display_name: dname || currentProfile?.display_name || 'Pemain', avatar: av })
        .eq('id', currentUser.id).select('*').single();
      if (error) return { ok: false, msg: error.message };
      currentProfile = data;
      notifyAuth();
      return { ok: true, profile: data };
    }
    const local = window.UnoStorage.saveLocalProfile({ display_name: dname || 'Tamu', avatar: av });
    notifyAuth();
    return { ok: true, profile: local };
  }

  async function updatePassword(newPassword) {
    await init();
    if (mode !== 'supabase' || !currentUser) return { ok: false, msg: 'Login akun online diperlukan.' };
    if (String(newPassword || '').length < 8) return { ok: false, msg: 'Password minimal 8 karakter.' };
    const { error } = await sb.auth.updateUser({ password: String(newPassword) });
    return error ? { ok: false, msg: error.message } : { ok: true };
  }

  async function uploadAvatar(file) {
    await init();
    if (mode !== 'supabase' || !currentUser) return { ok: false, msg: 'Login akun online diperlukan.' };
    if (!file || !/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 3 * 1024 * 1024)
      return { ok: false, msg: 'Pilih gambar PNG/JPG/WebP maksimal 3 MB.' };
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `${currentUser.id}/avatar.${ext}`;
    const { error: upErr } = await sb.storage.from('avatars').upload(path, file, { upsert: true, contentType: file.type });
    if (upErr) return { ok: false, msg: upErr.message + ' (Pastikan bucket avatars dibuat di Supabase.)' };
    const { data } = sb.storage.from('avatars').getPublicUrl(path);
    return updateProfile({ displayName: currentProfile?.display_name, avatar: data.publicUrl + '?v=' + Date.now() });
  }

  async function fetchPlayerHistory(username, limit = 20) {
    await init();
    if (mode !== 'supabase' || !sb) return [];
    const { data: profile } = await sb.from('profiles').select('id').eq('username', String(username || '').toLowerCase()).maybeSingle();
    if (!profile) return [];
    const { data } = await sb.from('match_history').select('*').eq('user_id', profile.id)
      .order('created_at', { ascending: false }).limit(limit);
    return data || [];
  }

  /* ---------------- MATCH RESULT, HISTORY & LEADERBOARD ---------------- */
  async function recordMatchResult(opts) {
    await init();
    if (mode === 'supabase' && currentUser) {
      const { data, error } = await sb.rpc('record_match_result', {
        p_mode: opts.mode || 'uno_role',
        p_match_type: opts.matchType || 'solo',
        p_difficulty: opts.difficulty || 'normal',
        p_role_id: opts.roleId || null,
        p_room_code: opts.roomCode || null,
        p_placement: opts.placement || 1,
        p_player_count: opts.playerCount || 4,
        p_won: !!opts.won,
        p_knocked_out: !!opts.knockedOut,
        p_cards_left: opts.cardsLeft || 0,
        p_duration_sec: Math.round(opts.durationSec || 0),
        p_skills_used: opts.skillsUsed || 0,
        p_opponent_elos: Array.isArray(opts.opponentElos) ? opts.opponentElos : [],
        p_reason: opts.reason || ''
      });
      if (!error && data) {
        currentProfile = data.profile || currentProfile;
        notifyAuth();
        return data;
      }
      console.warn('record_match_result fallback:', error);
    }
    const res = window.UnoStorage.recordLocalMatch(opts);
    notifyAuth();
    return res;
  }

  async function fetchMatchHistory(limit = 15) {
    await init();
    if (mode === 'supabase' && currentUser) {
      const { data, error } = await sb.from('match_history')
        .select('*').eq('user_id', currentUser.id)
        .order('created_at', { ascending: false }).limit(limit);
      if (!error && data) return data;
    }
    return window.UnoStorage.getLocalHistory().slice(0, limit);
  }

  async function fetchLeaderboard(board = 'elo', limit = 25) {
    await init();
    if (mode === 'supabase' && sb) {
      const col = board === 'solo_elo' ? 'solo_elo' : (board === 'level' ? 'level' : 'elo');
      const { data, error } = await sb.from('profiles')
        .select('id,username,display_name,avatar,level,xp,elo,solo_elo,wins,losses,matches,pvp_wins,pvp_matches,best_streak')
        .order(col, { ascending: false })
        .order(col === 'level' ? 'xp' : 'wins', { ascending: false })
        .limit(limit);
      if (!error && data) return { rows: data, isOnline: true };
    }
    const p = window.UnoStorage.getLocalProfile();
    return { rows: [p], isOnline: false };
  }

  /* ---------------- ROOMS & MULTIPLAYER ---------------- */
  function readLocalRooms() {
    try { return JSON.parse(localStorage.getItem(LOCAL_ROOMS_KEY) || '{}'); } catch (_) { return {}; }
  }
  function writeLocalRooms(map) {
    try { localStorage.setItem(LOCAL_ROOMS_KEY, JSON.stringify(map)); } catch (_) {}
  }

  function myPlayerPayload(roleId, isHost, seatIndex) {
    const { profile, user } = getState();
    return {
      client_id: window.UnoStorage.getClientId(),
      user_id: user?.id || null,
      display_name: profile.display_name || 'Pemain',
      avatar: profile.avatar || 'role:hacker',
      level: profile.level || 1,
      elo: profile.elo || 1000,
      role_id: roleId || 'hacker',
      is_ready: !!isHost,
      is_host: !!isHost,
      seat_index: seatIndex || 0
    };
  }

  // Release only memberships whose room has already finished or was deleted.
  // Active waiting/playing rooms are never silently cleared.
  async function releaseFinishedMembership(userId) {
    if (mode !== 'supabase' || !sb || !userId) return;
    const { data: memberships, error } = await sb.from('room_players')
      .select('room_code').eq('user_id', userId);
    if (error || !memberships?.length) return;
    for (const membership of memberships) {
      const code = String(membership.room_code || '').toUpperCase();
      if (!code) continue;
      const { data: room } = await sb.from('rooms').select('status').eq('code', code).maybeSingle();
      const updatedAt = room?.updated_at ? new Date(room.updated_at).getTime() : 0;
      const stalePlayingRoom = room?.status === 'playing' &&
        (!Number.isFinite(updatedAt) || Date.now() - updatedAt > 3 * 60 * 60 * 1000);
      if (!room || room.status === 'finished' || room.status === 'cancelled' || stalePlayingRoom) {
        await sb.from('room_players').delete().eq('room_code', code).eq('user_id', userId);
      }
    }
  }

  async function createRoom({ mode: gameMode = 'uno_role', isRanked = false, isPublic = true, maxPlayers = 4, fillBots = true, settings = {}, roleId = 'hacker' }) {
    await init();
    if (isRanked && !(mode === 'supabase' && currentUser)) {
      return { ok: false, msg: 'Room Ranked PvP wajib login ke akun Online.' };
    }
    const modeSettings = await fetchModeSettings();
    const enforced = modeSettings[isRanked ? 'ranked' : 'classic'] || { starting_cards: 7, turn_seconds: 20 };
    settings = Object.assign({}, settings, { startCards: Number(enforced.starting_cards) || 7, turnSeconds: Number(enforced.turn_seconds) || 20 });
    const code = genRoomCode();
    const { profile, user } = getState();
    const now = new Date().toISOString();
    const roomObj = {
      created_at: now, updated_at: now,
      code,
      host_client_id: window.UnoStorage.getClientId(),
      host_user_id: user?.id || null,
      host_name: profile.display_name || 'Host',
      mode: gameMode,
      is_ranked: !!isRanked,
      is_public: !!isPublic,
      status: 'waiting',
      max_players: Math.max(2, Math.min(4, Number(maxPlayers || 4))),
      fill_bots: isRanked ? false : !!fillBots,
      player_count: 1,
      settings: Object.assign({ turnSeconds: 20, startCards: 7, difficulty: 'normal' }, settings)
    };
    const me = myPlayerPayload(roleId, true, 0);

    if (mode === 'supabase' && sb) {
      if (user?.id) {
        await releaseFinishedMembership(user.id);
        const { data: occupied, error: occupiedErr } = await sb.from('room_players')
          .select('room_code').eq('user_id', user.id).limit(1).maybeSingle();
        if (occupiedErr) return { ok: false, msg: 'Gagal memeriksa keanggotaan room: ' + occupiedErr.message };
        if (occupied) return { ok: false, msg: 'Akun ini masih terdaftar di room lain yang masih aktif. Keluar dari room tersebut terlebih dahulu.' };
      }
      const { error: rErr } = await sb.from('rooms').insert(roomObj);
      if (rErr) return { ok: false, msg: rErr.message };
      const { error: pErr } = await sb.from('room_players').insert(Object.assign({ room_code: code }, me));
      if (pErr) {
        await sb.from('rooms').delete().eq('code', code);
        return { ok: false, msg: pErr.message };
      }
      return { ok: true, room: roomObj, players: [me], transport: 'supabase' };
    }

    const all = readLocalRooms();
    all[code] = { room: roomObj, players: [me] };
    writeLocalRooms(all);
    return { ok: true, room: roomObj, players: [me], transport: 'local' };
  }

  async function listPublicRooms() {
    await init();
    if (mode === 'supabase' && sb) {
      const { data, error } = await sb.from('rooms')
        .select('*').eq('is_public', true).eq('status', 'waiting')
        .order('updated_at', { ascending: false }).limit(20);
      if (!error && data) return { rows: data, isOnline: true };
    }
    const all = readLocalRooms();
    return {
      rows: Object.values(all).map(x => x.room).filter(r => r && r.status === 'waiting' && r.is_public),
      isOnline: false
    };
  }

  async function getRoomSnapshot(code) {
    const cleanCode = String(code || '').trim().toUpperCase();
    if (!cleanCode) return null;
    if (mode === 'supabase' && sb) {
      const { data: room } = await sb.from('rooms').select('*').eq('code', cleanCode).maybeSingle();
      if (!room) return null;
      const { data: players } = await sb.from('room_players').select('*').eq('room_code', cleanCode).order('seat_index', { ascending: true });
      return { room, players: players || [] };
    }
    const all = readLocalRooms();
    return all[cleanCode] || null;
  }

  async function joinRoom(code, roleId = 'hacker') {
    await init();
    const cleanCode = String(code || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4,8}$/.test(cleanCode)) return { ok: false, msg: 'Kode room harus 4–8 huruf/angka.' };
    const snap = await getRoomSnapshot(cleanCode);
    if (!snap) return { ok: false, msg: `Room ${cleanCode} tidak ditemukan.` };
    if (snap.room.status !== 'waiting') return { ok: false, msg: 'Match di room ini sudah dimulai.' };
    if (snap.room.is_ranked && !(mode === 'supabase' && currentUser)) {
      return { ok: false, msg: 'Room ini Ranked PvP — silakan login terlebih dahulu.' };
    }
    const cid = window.UnoStorage.getClientId();
    const myUserId = currentUser?.id || null;
    if (myUserId && snap.players.some(p => p.user_id === myUserId && p.client_id !== cid))
      return { ok: false, msg: 'Akun ini sudah berada di room lain pada perangkat/sesi lain.' };
    const exists = snap.players.find(p => p.client_id === cid);
    if (!exists && snap.players.length >= snap.room.max_players) {
      return { ok: false, msg: 'Room sudah penuh.' };
    }
    const freeSeat = [0, 1, 2, 3].find(s => !snap.players.some(p => p.seat_index === s));
    const seat = exists ? exists.seat_index : (freeSeat ?? snap.players.length);
    const isHost = snap.room.host_client_id === cid;
    const me = myPlayerPayload(roleId, isHost, seat);

    if (mode === 'supabase' && sb) {
      if (myUserId) await releaseFinishedMembership(myUserId);
      if (exists) {
        await sb.from('room_players').update({
          display_name: me.display_name, avatar: me.avatar, level: me.level, elo: me.elo, role_id: me.role_id
        }).eq('room_code', cleanCode).eq('client_id', cid);
      } else {
        const { error } = await sb.from('room_players').upsert(Object.assign({ room_code: cleanCode }, me), { onConflict: 'room_code,client_id' });
        if (error) return { ok: false, msg: error.message };
      }
      const next = await getRoomSnapshot(cleanCode);
      return { ok: true, room: next.room, players: next.players, transport: 'supabase' };
    }

    const all = readLocalRooms();
    const entry = all[cleanCode];
    if (!exists) entry.players.push(me);
    else Object.assign(exists, me);
    entry.room.player_count = entry.players.length;
    writeLocalRooms(all);
    return { ok: true, room: entry.room, players: entry.players, transport: 'local' };
  }

  async function updateRoomPlayer(code, patch) {
    const cleanCode = String(code || '').trim().toUpperCase();
    const cid = window.UnoStorage.getClientId();
    if (mode === 'supabase' && sb) {
      await sb.from('room_players').update(patch).eq('room_code', cleanCode).eq('client_id', cid);
      return;
    }
    const all = readLocalRooms();
    const entry = all[cleanCode];
    if (!entry) return;
    const p = entry.players.find(x => x.client_id === cid);
    if (p) Object.assign(p, patch);
    entry.room.player_count = entry.players.length;
    entry.room.updated_at = new Date().toISOString();
    writeLocalRooms(all);
  }

  async function updateRoomStatus(code, status) {
    const cleanCode = String(code || '').trim().toUpperCase();
    if (mode === 'supabase' && sb) {
      await sb.from('rooms').update({ status, updated_at: new Date().toISOString() }).eq('code', cleanCode);
      return;
    }
    const all = readLocalRooms();
    if (all[cleanCode]) {
      all[cleanCode].room.status = status;
      all[cleanCode].room.updated_at = new Date().toISOString();
      writeLocalRooms(all);
    }
  }

  async function removeRoomPlayer(code, clientId) {
    const cleanCode = String(code || '').trim().toUpperCase();
    const cid = String(clientId || '');
    if (!cleanCode || !cid) return { ok: false };
    if (mode === 'supabase' && sb) {
      const { error } = await sb.from('room_players').delete().eq('room_code', cleanCode).eq('client_id', cid);
      if (error) return { ok: false, msg: error.message };
      const snap = await getRoomSnapshot(cleanCode);
      if (snap) await sb.from('rooms').update({ player_count: snap.players.length, updated_at: new Date().toISOString() }).eq('code', cleanCode);
      return { ok: true };
    }
    const all = readLocalRooms(); const entry = all[cleanCode];
    if (!entry) return { ok: false };
    entry.players = entry.players.filter(p => p.client_id !== cid);
    entry.room.player_count = entry.players.length; entry.room.updated_at = new Date().toISOString();
    writeLocalRooms(all); return { ok: true };
  }

  async function leaveRoom(code) {
    const cleanCode = String(code || '').trim().toUpperCase();
    const cid = window.UnoStorage.getClientId();
    if (mode === 'supabase' && sb) {
      const before = await getRoomSnapshot(cleanCode);
      if (before?.room?.host_client_id === cid) {
        await sb.from('rooms').delete().eq('code', cleanCode);
        return;
      }
      await sb.from('room_players').delete().eq('room_code', cleanCode).eq('client_id', cid);
      const snap = await getRoomSnapshot(cleanCode);
      if (snap && snap.players.length === 0) {
        await sb.from('rooms').delete().eq('code', cleanCode);
      } else if (snap && snap.room.host_client_id === cid && snap.players.length) {
        const nextHost = [...snap.players].sort((a,b) => (a.seat_index || 0) - (b.seat_index || 0))[0];
        await sb.from('rooms').update({ host_client_id: nextHost.client_id, host_user_id: nextHost.user_id || null, host_name: nextHost.display_name || 'Host', updated_at: new Date().toISOString() }).eq('code', cleanCode);
        await sb.from('room_players').update({ is_host: true, is_ready: true }).eq('room_code', cleanCode).eq('client_id', nextHost.client_id);
      }
      return;
    }
    const all = readLocalRooms();
    const entry = all[cleanCode];
    if (!entry) return;
    const wasHost = entry.room.host_client_id === cid;
    if (wasHost) { delete all[cleanCode]; writeLocalRooms(all); return; }
    entry.players = entry.players.filter(x => x.client_id !== cid);
    entry.room.player_count = entry.players.length;
    entry.room.updated_at = new Date().toISOString();
    if (wasHost && entry.players.length) {
      entry.players.sort((a,b) => (a.seat_index || 0) - (b.seat_index || 0));
      const nextHost = entry.players[0];
      entry.room.host_client_id = nextHost.client_id;
      entry.room.host_user_id = nextHost.user_id || null;
      entry.room.host_name = nextHost.display_name || 'Host';
      nextHost.is_host = true; nextHost.is_ready = true;
    }
    if (entry.players.length === 0) delete all[cleanCode];
    writeLocalRooms(all);
  }


  /* ---------------- FRIENDS, PRESENCE & ADMIN ---------------- */
  async function searchPlayers(term) {
    await init();
    if (mode !== 'supabase' || !currentUser) return { ok:false, msg:'Login akun online diperlukan.', rows:[] };
    const q = String(term || '').trim().toLowerCase().replace(/[%_,]/g, '');
    if (q.length < 3) return { ok:false, msg:'Masukkan minimal 3 karakter username.', rows:[] };
    const { data, error } = await sb.from('profiles').select('id,username,display_name,avatar,level,elo')
      .or(`username.ilike.%${q}%,display_name.ilike.%${q}%`).neq('id', currentUser.id).limit(12);
    if (error) return { ok:false, msg:error.message, rows:[] };
    const ids = (data || []).map(x=>x.id);
    let presence = [];
    if (ids.length) { const r = await sb.from('player_presence').select('user_id,status,last_seen').in('user_id',ids); presence = r.data || []; }
    const map = new Map(presence.map(x=>[x.user_id,x]));
    return { ok:true, rows:(data || []).map(x=>Object.assign({},x,{presence:normalizePresence(map.get(x.id))})) };
  }
  async function sendFriendRequest(username) {
    await init();
    if (mode !== 'supabase' || !currentUser) return {ok:false,msg:'Login akun online diperlukan.'};
    const clean = String(username || '').trim().toLowerCase().replace(/^@/, '');
    if (!/^[a-z0-9_]{3,20}$/.test(clean)) return {ok:false,msg:'Username tidak valid. Gunakan 3–20 huruf kecil, angka, atau _.'};
    const {data:target,error:findErr}=await sb.from('profiles').select('id,username').eq('username',clean).maybeSingle();
    if (findErr) return {ok:false,msg:'Gagal mencari pemain: '+findErr.message};
    if (!target) return {ok:false,msg:'Pemain tidak ditemukan.'};
    if (target.id===currentUser.id) return {ok:false,msg:'Tidak bisa menambahkan akun sendiri.'};
    const {data:existing,error:checkErr}=await sb.from('friend_requests').select('id,sender_id,receiver_id,status')
      .or(`and(sender_id.eq.${currentUser.id},receiver_id.eq.${target.id}),and(sender_id.eq.${target.id},receiver_id.eq.${currentUser.id})`)
      .order('created_at',{ascending:false}).limit(1);
    if (checkErr) return {ok:false,msg:'Gagal memeriksa status pertemanan: '+checkErr.message};
    const old=(existing||[])[0];
    if (old?.status==='accepted') return {ok:false,msg:'Kalian sudah berteman.'};
    if (old?.status==='pending' && old.sender_id===currentUser.id) return {ok:false,msg:'Permintaan teman sudah terkirim. Tunggu konfirmasi.'};
    if (old?.status==='declined' && old.sender_id===currentUser.id) {
      const {data:resent,error}=await sb.from('friend_requests').update({status:'pending',created_at:new Date().toISOString()}).eq('id',old.id).eq('sender_id',currentUser.id).eq('status','declined').select('id').maybeSingle();
      if(error)return {ok:false,msg:'Gagal mengirim ulang permintaan: '+error.message};
      if(!resent)return {ok:false,msg:'Permintaan sudah berubah. Coba segarkan.'};
      return {ok:true,msg:'Permintaan teman dikirim ulang.'};
    }
    if (old?.status==='pending' && old.receiver_id===currentUser.id) {
      const {data:updated,error}=await sb.from('friend_requests').update({status:'accepted'}).eq('id',old.id).eq('receiver_id',currentUser.id).eq('status','pending').select('id').maybeSingle();
      if(error)return {ok:false,msg:'Gagal menerima permintaan: '+error.message};
      if(!updated)return {ok:false,msg:'Permintaan sudah berubah. Segarkan daftar teman.'};
      return {ok:true,msg:'Permintaan teman diterima. Kalian sekarang berteman.'};
    }
    const {error}=await sb.from('friend_requests').insert({sender_id:currentUser.id,receiver_id:target.id,status:'pending'});
    if (error) return {ok:false,msg:error.code==='23505'?'Permintaan teman sudah ada.':error.message};
    return {ok:true,msg:'Permintaan teman terkirim.'};
  }
  async function getFriends() {
    await init();
    if (mode !== 'supabase' || !currentUser) return {ok:false,msg:'Login akun online diperlukan.',friends:[],incoming:[],outgoing:[]};
    const {data:req,error}=await sb.from('friend_requests').select('*').or(`sender_id.eq.${currentUser.id},receiver_id.eq.${currentUser.id}`).order('created_at',{ascending:false}).limit(100);
    if(error)return {ok:false,msg:error.message,friends:[],incoming:[],outgoing:[]};
    const rows=req||[], ids=[...new Set(rows.filter(x=>x.status==='accepted').map(x=>x.sender_id===currentUser.id?x.receiver_id:x.sender_id))];
    const incoming=rows.filter(x=>x.receiver_id===currentUser.id&&x.status==='pending');
    const outgoing=rows.filter(x=>x.sender_id===currentUser.id&&x.status==='pending');
    const lookupIds=[...new Set([...ids,...incoming.map(x=>x.sender_id),...outgoing.map(x=>x.receiver_id)])];
    let profiles=[]; if(lookupIds.length){const r=await sb.from('profiles').select('id,username,display_name,avatar,level,elo').in('id',lookupIds);if(r.error)return {ok:false,msg:r.error.message,friends:[],incoming:[],outgoing:[]};profiles=r.data||[];}
    let presence=[]; if(lookupIds.length){const r=await sb.from('player_presence').select('user_id,status,last_seen').in('user_id',lookupIds);presence=r.data||[];}
    const pm=new Map(presence.map(x=>[x.user_id,x]));
    const decorate=x=>Object.assign({},x,{presence:normalizePresence(pm.get(x.id))});
    const byId=new Map(profiles.map(x=>[x.id,x]));
    return {ok:true,friends:profiles.filter(x=>ids.includes(x.id)).map(decorate),incoming:incoming.map(r=>({request:r,player:decorate(byId.get(r.sender_id)||{id:r.sender_id,username:'unknown',display_name:'Pemain'})})),outgoing:outgoing.map(r=>({request:r,player:decorate(byId.get(r.receiver_id)||{id:r.receiver_id,username:'unknown',display_name:'Pemain'})}))};
  }
  async function respondFriendRequest(requestId, accept) {
    await init(); if(mode!=='supabase'||!currentUser)return {ok:false,msg:'Login diperlukan.'};
    const {data,error}=await sb.from('friend_requests').update({status:accept?'accepted':'declined'}).eq('id',requestId).eq('receiver_id',currentUser.id).eq('status','pending').select('id').maybeSingle();
    if(error)return {ok:false,msg:error.message};
    if(!data)return {ok:false,msg:'Permintaan tidak ditemukan atau sudah diproses. Segarkan daftar.'};
    return {ok:true,msg:accept?'Teman ditambahkan.':'Permintaan ditolak.'};
  }
  async function updatePresence(status='online') {
    await init(); if(mode!=='supabase'||!currentUser)return {ok:false};
    const {error}=await sb.from('player_presence').upsert({user_id:currentUser.id,status,last_seen:new Date().toISOString()},{onConflict:'user_id'});
    return {ok:!error,msg:error?.message};
  }
  async function fetchRoleCatalog() {
    await init(); if(mode!=='supabase'||!sb)return [];
    const {data}=await sb.from('role_catalog').select('id,name,short,description,effect,image_url').order('created_at',{ascending:true});
    return data||[];
  }
  async function fetchRoleElo() {
    await init(); if(mode!=='supabase'||!currentUser)return [];
    const {data}=await sb.from('role_elo').select('role_id,elo,ranked_matches').eq('user_id',currentUser.id).order('elo',{ascending:false});
    return data||[];
  }
  async function adminRequest(action, payload={}) {
    await init(); if(mode!=='supabase'||!currentUser)return {ok:false,msg:'Login admin diperlukan.'};
    const {data,error}=await sb.functions.invoke('uno-admin',{body:{action,...payload}});
    if(error)return {ok:false,msg:error.message};
    return data||{ok:false,msg:'Respons admin tidak valid.'};
  }
  async function fetchModeSettings() {
    await init(); if(mode!=='supabase'||!sb)return {ranked:{starting_cards:7,turn_seconds:20},classic:{starting_cards:7,turn_seconds:30}};
    const {data,error}=await sb.from('game_mode_settings').select('*');
    if(error||!data?.length)return {ranked:{starting_cards:7,turn_seconds:20},classic:{starting_cards:7,turn_seconds:30}};
    return Object.fromEntries(data.map(x=>[x.mode,x]));
  }

  /* ---------------- REALTIME CHANNEL (Supabase + BroadcastChannel) ---------------- */
  function openRoomChannel(code, handlers) {
    const cleanCode = String(code || '').trim().toUpperCase();
    const h = handlers || {};
    let entry = roomChannels.get(cleanCode);
    if (entry) {
      entry.handlers.add(h);
      return entry.api;
    }
    const handlersSet = new Set([h]);
    const dispatch = (method, value) => handlersSet.forEach(x => { try { if (typeof x[method] === 'function') x[method](value); } catch (e) { console.warn(e); } });
    let transport, pending = [], subscribed = false;
    if (mode === 'supabase' && sb) {
      const ch = sb.channel('uno_room_' + cleanCode, { config: { broadcast: { self: false } } });
      ch.on('broadcast', { event: 'msg' }, ({ payload }) => dispatch('onEvent', payload));
      ch.on('postgres_changes', { event: '*', schema: 'public', table: 'room_players', filter: `room_code=eq.${cleanCode}` }, () => dispatch('onRoomChange'));
      ch.on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `code=eq.${cleanCode}` }, () => dispatch('onRoomChange'));
      ch.subscribe(status => {
        if (status === 'SUBSCRIBED') {
          subscribed = true;
          while (pending.length) ch.send({ type: 'broadcast', event: 'msg', payload: pending.shift() });
          dispatch('onReady');
        }
      });
      transport = { send(payload) { if (subscribed) ch.send({ type: 'broadcast', event: 'msg', payload }); else pending.push(payload); }, close() { try { sb.removeChannel(ch); } catch (_) {} } };
    } else {
      const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('uno_local_' + cleanCode) : null;
      if (bc) bc.onmessage = ev => {
        const msg = ev.data; if (!msg) return;
        if (msg.type === '__room_change') dispatch('onRoomChange'); else dispatch('onEvent', msg);
      };
      setTimeout(() => dispatch('onReady'), 30);
      transport = { send(payload) { if (bc) bc.postMessage(payload); }, notifyRoomChange() { if (bc) bc.postMessage({ type: '__room_change' }); }, close() { if (bc) try { bc.close(); } catch (_) {} } };
    }
    const api = {
      send(payload) { transport.send(payload); },
      notifyRoomChange() { if (transport.notifyRoomChange) transport.notifyRoomChange(); else transport.send({ type: '__room_change' }); },
      addHandler(handler) { handlersSet.add(handler || {}); },
      close() { handlersSet.delete(h); if (handlersSet.size === 0) { transport.close(); roomChannels.delete(cleanCode); } }
    };
    entry = { handlers: handlersSet, api };
    roomChannels.set(cleanCode, entry);
    return api;
  }

  function getSharedRoomChannel(code) {
    const entry = roomChannels.get(String(code || '').trim().toUpperCase());
    return entry ? entry.api : null;
  }
  function onRoomEvent(code, handler) {
    const ch = getSharedRoomChannel(code);
    if (ch) ch.addHandler(handler);
    return ch;
  }

  return {
    init, reinit, getState, onAuthChange, refreshProfile,
    register, login, logout, updateProfile, updatePassword, uploadAvatar, fetchPlayerHistory,
    recordMatchResult, fetchMatchHistory, fetchLeaderboard,
    createRoom, listPublicRooms, getRoomSnapshot, joinRoom,
    updateRoomPlayer, updateRoomStatus, removeRoomPlayer, leaveRoom, openRoomChannel, getSharedRoomChannel, onRoomEvent,
    searchPlayers, sendFriendRequest, getFriends, respondFriendRequest, updatePresence, fetchRoleElo, fetchRoleCatalog, adminRequest, fetchModeSettings
  };
})();
